const Order = require("../models/Order");
const Product = require("../models/Product");
const Category = require("../models/Category");
const User = require("../models/User");
const bcrypt = require("bcryptjs");
const { getBalances } = require("../utils/cash");
const {
  adminProductsQuerySchema,
  adminUsersQuerySchema,
  updateUserSchema,
  deliveryMenQuerySchema,
  createDeliveryManSchema,
  updateDeliveryManSchema,
} = require("../validators/admin.validator");
const sendValidationError = require("../utils/sendValidationError");
const escapeRegex = require("../utils/escapeRegex");
const { round2 } = require("../utils/quantity");
const { ORDER_STATUSES } = require("../constants/order");

// "Today" depends on the time zone. 11pm in Dhaka is already tomorrow in UTC,
// so we do all day calculations in the shop's own time zone.
const TIMEZONE = process.env.TIMEZONE || "Asia/Dhaka";
const DAY_MS = 24 * 60 * 60 * 1000;

// Date -> "2026-11-21" (the day in the shop's time zone)
const dayKey = (date) => date.toLocaleDateString("en-CA", { timeZone: TIMEZONE });

// Same pagination object as everywhere else
const paginationInfo = (page, limit, total) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
});

// GET /api/admin/dashboard
// Numbers for the admin home page.
// "sales" = total of all orders that are NOT cancelled.
exports.getDashboard = async (req, res) => {
  const since = new Date(Date.now() - 8 * DAY_MS); // a little extra, we trim below
  const notCancelled = { status: { $ne: "cancelled" } };

  // These queries don't depend on each other, so run them ALL at the same time
  const [daily, byStatus, allTime, customers, activeProducts, lowStock, outOfStock, unassigned, balances] =
    await Promise.all([
      // Sales per day for the last week
      Order.aggregate([
        { $match: { ...notCancelled, createdAt: { $gte: since } } },
        {
          $group: {
            _id: {
              $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: TIMEZONE },
            },
            orders: { $sum: 1 },
            sales: { $sum: "$total" },
          },
        },
      ]),

      // How many orders are in each status
      Order.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),

      // Everything since the shop started
      Order.aggregate([
        { $match: notCancelled },
        { $group: { _id: null, orders: { $sum: 1 }, sales: { $sum: "$total" } } },
      ]),

      User.countDocuments({ role: "user" }),
      Product.countDocuments({ isActive: true }),

      // low stock: more than 0, but at or below the product's own threshold
      Product.countDocuments({
        isActive: true,
        $expr: { $and: [{ $gt: ["$stock", 0] }, { $lte: ["$stock", "$lowStockThreshold"] }] },
      }),
      Product.countDocuments({ isActive: true, stock: 0 }),

      // Orders that are ready to go but have no delivery man yet
      Order.countDocuments({
        status: { $in: ["confirmed", "processing", "out_for_delivery"] },
        deliveryMan: null,
      }),

      // Cash the delivery men still have to hand over
      getBalances(),
    ]);

  // Build exactly 7 days (oldest first). Days with no orders show as 0, not missing.
  const dailyByDate = new Map(daily.map((d) => [d._id, d]));
  const last7Days = [];
  for (let i = 6; i >= 0; i--) {
    const date = dayKey(new Date(Date.now() - i * DAY_MS));
    const row = dailyByDate.get(date);
    last7Days.push({ date, orders: row?.orders ?? 0, sales: round2(row?.sales ?? 0) });
  }

  // Every status appears in the result, even with 0 orders
  const statusCounts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0]));
  for (const row of byStatus) statusCounts[row._id] = row.count;

  res.json({
    success: true,
    dashboard: {
      today: last7Days[6],
      last7Days,
      orderStatus: statusCounts,
      allTime: {
        orders: allTime[0]?.orders ?? 0,
        sales: round2(allTime[0]?.sales ?? 0),
      },
      customers,
      activeProducts,
      inventory: { lowStock, outOfStock },
      delivery: {
        unassigned,
        cashDue: round2([...balances.values()].reduce((sum, b) => sum + Math.max(b.due, 0), 0)),
      },
    },
  });
};

// GET /api/admin/products
// Like the public list, but admin also sees hidden products and can filter by stock.
exports.listProducts = async (req, res) => {
  const result = adminProductsQuerySchema.safeParse(req.query);
  if (!result.success) return sendValidationError(res, result.error);
  const { page, limit, search, category, isActive, stock, sort } = result.data;

  // NO "visibleToCustomers" filter here, so hidden and expired products are included
  const filter = {};

  if (isActive !== undefined) filter.isActive = isActive;

  if (search) {
    const regex = { $regex: escapeRegex(search), $options: "i" };
    filter.$or = [{ name: regex }, { sku: regex }];
  }

  if (category) {
    const found = await Category.findOne({ slug: category });
    filter.category = found ? found._id : null; // unknown slug -> matches nothing
  }

  if (stock === "in") filter.stock = { $gt: 0 };
  if (stock === "out") filter.stock = 0;
  if (stock === "low") {
    // Compare two fields of the SAME product, so we need $expr
    filter.$expr = { $and: [{ $gt: ["$stock", 0] }, { $lte: ["$stock", "$lowStockThreshold"] }] };
  }

  const sortOptions = {
    newest: { createdAt: -1 },
    price_asc: { price: 1 },
    price_desc: { price: -1 },
    stock_asc: { stock: 1 }, // lowest stock first: what to restock next
  };

  const [products, total] = await Promise.all([
    Product.find(filter)
      .populate("category", "name slug")
      .sort(sortOptions[sort])
      .skip((page - 1) * limit)
      .limit(limit),
    Product.countDocuments(filter),
  ]);

  res.json({ success: true, products, pagination: paginationInfo(page, limit, total) });
};

// GET /api/admin/users
exports.listUsers = async (req, res) => {
  const result = adminUsersQuerySchema.safeParse(req.query);
  if (!result.success) return sendValidationError(res, result.error);
  const { page, limit, search, role, isActive } = result.data;

  const filter = {};
  if (role) filter.role = role;
  // old users have no isActive field, so "active" means "not explicitly false"
  if (isActive === true) filter.isActive = { $ne: false };
  if (isActive === false) filter.isActive = false;
  if (search) {
    const regex = { $regex: escapeRegex(search), $options: "i" };
    filter.$or = [{ name: regex }, { email: regex }];
  }

  const [users, total] = await Promise.all([
    // select = send ONLY these fields. The password hash must never leave the server.
    User.find(filter)
      .select("name email phone role isActive createdAt")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    User.countDocuments(filter),
  ]);

  res.json({ success: true, users, pagination: paginationInfo(page, limit, total) });
};

// Same safe fields everywhere an admin sees a user (never the password hash)
const USER_FIELDS = "name email phone role isActive createdAt updatedAt";

// GET /api/admin/users/:id
// The user plus a small summary of their orders (cancelled orders are not counted).
exports.getUser = async (req, res) => {
  const user = await User.findById(req.params.id).select(USER_FIELDS);
  if (!user) return res.status(404).json({ success: false, message: "User not found" });

  const [stats, recentOrders] = await Promise.all([
    Order.aggregate([
      { $match: { user: user._id, status: { $ne: "cancelled" } } },
      { $group: { _id: null, orders: { $sum: 1 }, totalSpent: { $sum: "$total" } } },
    ]),
    Order.find({ user: user._id })
      .sort({ createdAt: -1 })
      .limit(5)
      .select("orderNumber status paymentStatus total createdAt"),
  ]);

  res.json({
    success: true,
    user,
    stats: { orders: stats[0]?.orders ?? 0, totalSpent: round2(stats[0]?.totalSpent ?? 0) },
    recentOrders,
  });
};

// PATCH /api/admin/users/:id   body: { role?, isActive? }
exports.updateUser = async (req, res) => {
  const result = updateUserSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);

  // An admin can't demote or block THEMSELVES, or the shop could end up with no admin.
  if (String(req.params.id) === String(req.user._id)) {
    return res
      .status(400)
      .json({ success: false, message: "You can't change your own role or block yourself" });
  }

  const user = await User.findByIdAndUpdate(req.params.id, result.data, {
    new: true,
    runValidators: true,
  }).select(USER_FIELDS);
  if (!user) return res.status(404).json({ success: false, message: "User not found" });

  res.json({ success: true, message: "User updated", user });
};

// GET /api/admin/products/:id
// Unlike the public one, this also returns hidden (inactive) products.
exports.getProduct = async (req, res) => {
  const product = await Product.findById(req.params.id).populate("category", "name slug");
  if (!product) return res.status(404).json({ success: false, message: "Product not found" });

  res.json({ success: true, product });
};

// GET /api/admin/orders/:id
// Full order plus who ordered it.
exports.getOrder = async (req, res) => {
  const order = await Order.findById(req.params.id)
    .populate("user", "name email phone")
    .populate("deliveryMan", "name phone");
  if (!order) return res.status(404).json({ success: false, message: "Order not found" });

  res.json({ success: true, order });
};

// DELETE /api/admin/orders/:id
exports.deleteOrder = async (req, res) => {
  const order = await Order.findByIdAndDelete(req.params.id);
  if (!order) return res.status(404).json({ success: false, message: "Order not found" });

  res.json({ success: true, message: "Order deleted" });
};

// DELETE /api/admin/users/:id
exports.deleteUser = async (req, res) => {
  if (String(req.params.id) === String(req.user._id)) {
    return res
      .status(400)
      .json({ success: false, message: "You can't delete your own account" });
  }

  const user = await User.findByIdAndDelete(req.params.id);
  if (!user) return res.status(404).json({ success: false, message: "User not found" });

  res.json({ success: true, message: "User deleted" });
};

// ---------------------------------------------------------------------------
// Delivery men. A delivery man is a User with role "delivery" (created here by an admin).
// ---------------------------------------------------------------------------
const DELIVERY_FIELDS = "name email phone isActive createdAt";

// GET /api/admin/delivery-men?search=&isActive=
// Every delivery man with how many orders they have right now / delivered in total.
exports.listDeliveryMen = async (req, res) => {
  const result = deliveryMenQuerySchema.safeParse(req.query);
  if (!result.success) return sendValidationError(res, result.error);
  const { search, isActive } = result.data;

  const filter = { role: "delivery" };
  if (isActive === true) filter.isActive = { $ne: false };
  if (isActive === false) filter.isActive = false;
  if (search) {
    const regex = { $regex: escapeRegex(search), $options: "i" };
    filter.$or = [{ name: regex }, { email: regex }, { phone: regex }];
  }

  const men = await User.find(filter).select(DELIVERY_FIELDS).sort({ createdAt: -1 });

  const counts = await Order.aggregate([
    { $match: { deliveryMan: { $in: men.map((m) => m._id) } } },
    { $group: { _id: { man: "$deliveryMan", status: "$status" }, count: { $sum: 1 } } },
  ]);
  const stats = new Map(men.map((m) => [String(m._id), { active: 0, delivered: 0 }]));
  for (const row of counts) {
    const s = stats.get(String(row._id.man));
    if (!s) continue;
    if (row._id.status === "delivered") s.delivered += row.count;
    else if (["confirmed", "processing", "out_for_delivery"].includes(row._id.status)) s.active += row.count;
  }

  res.json({
    success: true,
    deliveryMen: men.map((m) => ({ ...m.toJSON(), orders: stats.get(String(m._id)) })),
  });
};

// POST /api/admin/delivery-men   body: { name, email, phone, password }
exports.createDeliveryMan = async (req, res) => {
  const result = createDeliveryManSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);
  const { name, email, phone, password } = result.data;

  // A duplicate email is turned into a 409 by the error handler in app.js
  const user = await User.create({
    name,
    email,
    phone,
    role: "delivery",
    password: await bcrypt.hash(password, 10),
  });

  res.status(201).json({
    success: true,
    message: "Delivery man created",
    deliveryMan: await User.findById(user._id).select(DELIVERY_FIELDS),
  });
};

// PATCH /api/admin/delivery-men/:id   body: { name?, phone?, isActive?, password? }
exports.updateDeliveryMan = async (req, res) => {
  const result = updateDeliveryManSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);
  const { password, ...changes } = result.data;

  if (password) {
    changes.password = await bcrypt.hash(password, 10);
    // old login tokens stop working (see protect in middlewares/auth.js)
    changes.passwordChangedAt = new Date(Date.now() - 1000);
  }

  const user = await User.findOneAndUpdate({ _id: req.params.id, role: "delivery" }, changes, {
    returnDocument: "after",
    runValidators: true,
  }).select(DELIVERY_FIELDS);
  if (!user) return res.status(404).json({ success: false, message: "Delivery man not found" });

  res.json({ success: true, message: "Delivery man updated", deliveryMan: user });
};
