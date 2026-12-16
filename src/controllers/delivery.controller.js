const Order = require("../models/Order");
const CashSettlement = require("../models/CashSettlement");
const { getBalances } = require("../utils/cash");
const { DELIVERY_FLOW } = require("../constants/order");
const { round2 } = require("../utils/quantity");
const sendValidationError = require("../utils/sendValidationError");
const { deliveryOrdersQuerySchema, deliveryStatusSchema } = require("../validators/delivery.validator");

// Everything here is for a logged-in user with role "delivery" (see delivery.routes.js).
// A delivery man only ever sees orders where deliveryMan is HIM.

const TAB_STATUSES = {
  active: ["confirmed", "processing", "out_for_delivery"],
  done: ["delivered"],
  failed: ["failed"],
};

// Only what a delivery man needs. No prices of items, no customer email.
const SELECT =
  "orderNumber status items.name items.variantLabel items.quantity items.unitSize items.unit shippingAddress note total paymentMethod paymentStatus assignedAt deliveredAt failReason createdAt updatedAt";

const paginationInfo = (page, limit, total) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
});

// GET /api/delivery/summary
// Numbers for the top of the delivery home page.
exports.getSummary = async (req, res) => {
  const me = req.user._id;
  const myCash = (await getBalances([me])).get(String(me));
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const [byStatus, cash] = await Promise.all([
    Order.aggregate([{ $match: { deliveryMan: me } }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    // Cash on delivery money this person collected (delivered orders)
    Order.aggregate([
      { $match: { deliveryMan: me, status: "delivered", paymentMethod: "cod" } },
      {
        $group: {
          _id: null,
          total: { $sum: "$total" },
          today: { $sum: { $cond: [{ $gte: ["$deliveredAt", startOfToday] }, "$total", 0] } },
          deliveredToday: { $sum: { $cond: [{ $gte: ["$deliveredAt", startOfToday] }, 1, 0] } },
        },
      },
    ]),
  ]);

  const count = (statuses) =>
    byStatus.filter((r) => statuses.includes(r._id)).reduce((sum, r) => sum + r.count, 0);

  res.json({
    success: true,
    summary: {
      toStart: count(["confirmed", "processing"]),
      onTheWay: count(["out_for_delivery"]),
      delivered: count(["delivered"]),
      failed: count(["failed"]),
      deliveredToday: cash[0]?.deliveredToday ?? 0,
      cashToday: round2(cash[0]?.today ?? 0),
      cashTotal: round2(cash[0]?.total ?? 0),
      cashDue: myCash.due, // still to hand over to the shop
    },
  });
};

// GET /api/delivery/orders?tab=active|done|failed&page&limit
exports.listMyDeliveries = async (req, res) => {
  const result = deliveryOrdersQuerySchema.safeParse(req.query);
  if (!result.success) return sendValidationError(res, result.error);
  const { tab, page, limit } = result.data;

  const filter = { deliveryMan: req.user._id, status: { $in: TAB_STATUSES[tab] } };
  // Oldest first for work to do (handle them in order), newest first for history
  const sort = tab === "active" ? { assignedAt: 1, createdAt: 1 } : { updatedAt: -1 };

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .select(SELECT)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit),
    Order.countDocuments(filter),
  ]);

  res.json({ success: true, orders, pagination: paginationInfo(page, limit, total) });
};

// GET /api/delivery/orders/:id
exports.getMyDelivery = async (req, res) => {
  const order = await Order.findOne({ _id: req.params.id, deliveryMan: req.user._id }).select(SELECT);
  // Same 404 for "not found" and "not yours"
  if (!order) return res.status(404).json({ success: false, message: "Order not found" });
  res.json({ success: true, order });
};

// PATCH /api/delivery/orders/:id/status
// body: { status: "out_for_delivery" | "delivered" | "failed", reason? }
exports.updateMyDeliveryStatus = async (req, res) => {
  const result = deliveryStatusSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);
  const { status: newStatus, reason } = result.data;

  const order = await Order.findOne({ _id: req.params.id, deliveryMan: req.user._id });
  if (!order) return res.status(404).json({ success: false, message: "Order not found" });

  if (!DELIVERY_FLOW[order.status]?.includes(newStatus)) {
    return res.status(400).json({
      success: false,
      message: `Cannot change status from "${order.status}" to "${newStatus}"`,
    });
  }

  const changes = { status: newStatus };
  if (newStatus === "delivered") {
    // Cash on delivery: the money is collected now (online orders were paid already)
    if (order.paymentMethod === "cod") changes.paymentStatus = "paid";
    changes.deliveredAt = new Date();
  }
  if (newStatus === "failed") changes.failReason = reason;

  // The filter makes sure the order did not change (e.g. cancelled by an admin) meanwhile
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, deliveryMan: req.user._id, status: order.status },
    changes,
    { returnDocument: "after" }
  ).select(SELECT);
  if (!updated) {
    return res
      .status(409)
      .json({ success: false, message: "This order was just updated by someone else. Refresh and try again." });
  }

  res.json({ success: true, order: updated });
};

// GET /api/delivery/cash
// How much cash I collected, handed over, and still have to give the shop.
exports.getMyCash = async (req, res) => {
  const [balances, settlements] = await Promise.all([
    getBalances([req.user._id]),
    CashSettlement.find({ deliveryMan: req.user._id })
      .select("amount note createdAt")
      .sort({ createdAt: -1 })
      .limit(30),
  ]);
  const { collected, settled, due } = balances.get(String(req.user._id));
  res.json({ success: true, cash: { collected, settled, due }, settlements });
};
