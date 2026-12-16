const crypto = require("crypto");
const mongoose = require("mongoose");
const Order = require("../models/Order");
const Cart = require("../models/Cart");
const Product = require("../models/Product");
const Coupon = require("../models/Coupon");
const Address = require("../models/Address");
const User = require("../models/User");
const LandingPage = require("../models/LandingPage");
const {
  trackOrderSchema,
  createOrderSchema,
  previewOrderSchema,
  updateStatusSchema,
  listOrdersSchema,
  assignDeliverySchema,
  refundSchema,
} = require("../validators/order.validator");
const { landingOrderSchema } = require("../validators/landing.validator");
const { bestTier, tierAmount, tierLabel } = require("../utils/landingDiscount");
const sendValidationError = require("../utils/sendValidationError");
const { isVisibleToCustomers } = require("../utils/productVisibility");
const { round2, quantityError } = require("../utils/quantity");
const { STATUS_FLOW, CUSTOMER_CANCELLABLE } = require("../constants/order");
const { isConfigured } = require("../utils/sslcommerz");
const { startPayment } = require("./payment.controller");
const { getSettings } = require("../utils/settings");
const { getSellable } = require("../utils/variant");
const { normalizeUnit } = require("../utils/unit");
const { getDealMap } = require("../utils/flashDeal");
const {
  getCouponError,
  getEligibleSubtotal,
  calculateDiscount,
  calculateTotals,
  releaseCoupon,
} = require("../utils/coupon");

// "ORD-20261120-4F2A9C": date + 6 random hex characters
const makeOrderNumber = () => {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, ""); // 20261120
  return `ORD-${date}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
};

// Stock of a product with variants lives in each variant, and the product's own "stock" is
// the total of them (see the Product model). So both numbers change together.
const stockFilter = (item) => (item.variant ? { "variants._id": item.variant } : {});
const stockUpdate = (item, amount) =>
  item.variant
    ? { $inc: { "variants.$[v].stock": amount, stock: amount } }
    : { $inc: { stock: amount } };
const arrayFilters = (item) =>
  item.variant ? [{ "v._id": new mongoose.Types.ObjectId(item.variant) }] : undefined;

// Give stock back to the products. Used when an order is cancelled or fails halfway.
// bulkWrite sends all updates to MongoDB in ONE request.
const restockItems = (items) =>
  Product.bulkWrite(
    items.map((item) => ({
      updateOne: {
        filter: { _id: item.product, ...stockFilter(item) },
        update: stockUpdate(item, item.quantity),
        arrayFilters: arrayFilters(item),
      },
    }))
  );

exports.restockItems = restockItems;

// An online order that was already paid and then cancelled needs a refund. We only flag it;
// the admin sends the money back from the SSLCommerz panel.
const flagRefund = (order) =>
  order.paymentMethod === "online" && order.paymentStatus === "paid"
    ? Order.updateOne({ _id: order._id, paymentStatus: "paid" }, { paymentStatus: "refund_pending" })
    : null;

// Takes stock for one order line. ONE atomic operation: the check "enough stock" and the
// subtraction happen together. Returns false when the stock was not enough.
const reserveItem = async (item) => {
  const filter = item.variant
    ? { _id: item.product, variants: { $elemMatch: { _id: item.variant, stock: { $gte: item.quantity } } } }
    : { _id: item.product, stock: { $gte: item.quantity } };

  const update = await Product.updateOne(filter, stockUpdate(item, -item.quantity), {
    arrayFilters: arrayFilters(item),
  });
  return update.modifiedCount > 0;
};

// Turns the cart into order lines using the CURRENT product data (price, variant, stock).
// Problems are collected (not thrown) so the customer can fix them all at once.
const buildOrderLines = (cart, productById, dealMap) => {
  const problems = [];
  const lines = [];

  for (const item of cart.items) {
    const product = productById.get(item.product.toString());

    if (!product || !isVisibleToCustomers(product)) {
      problems.push({ productId: item.product, message: "This product is no longer available" });
      continue;
    }
    const { sellable, error: variantError } = getSellable(
      product,
      item.variant,
      dealMap.get(product._id.toString())?.discountPercent // live flash deal, if any
    );
    if (variantError) {
      problems.push({ productId: product._id, name: product.name, message: variantError });
      continue;
    }
    const error = quantityError(sellable, item.quantity);
    if (error) {
      problems.push({ productId: product._id, name: product.name, message: error });
      continue;
    }

    lines.push({
      product: product._id,
      variant: sellable.variantId,
      variantLabel: sellable.label ?? undefined,
      name: product.name,
      slug: product.slug,
      image: product.images[0],
      unit: normalizeUnit(product.unit),
      unitSize: sellable.unitSize,
      price: sellable.price, // frozen price, taken from the DB (never from the client)
      quantity: item.quantity,
      lineTotal: round2(sellable.price * item.quantity),
    });
  }
  return { lines, problems };
};

// Pagination helper: builds the same { page, limit, total, totalPages } object everywhere
const paginationInfo = (page, limit, total) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
});

// POST /api/orders   (checkout)
exports.createOrder = async (req, res) => {
  const result = createOrderSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);

  const settings = await getSettings();
  if (settings.maintenance.enabled) {
    return res.status(503).json({ success: false, message: settings.maintenance.message });
  }
  if (!settings.order.paymentMethods.includes(result.data.paymentMethod)) {
    return res.status(400).json({ success: false, message: "This payment method is not available" });
  }
  if (result.data.paymentMethod === "online" && !isConfigured()) {
    return res.status(503).json({ success: false, message: "Online payment is not available right now" });
  }

  // Step 0: where to deliver. Either typed in, or a saved address (must be MINE).
  let shippingAddress = result.data.shippingAddress;
  if (result.data.addressId) {
    const saved = await Address.findOne({ _id: result.data.addressId, user: req.user._id });
    if (!saved) {
      return res.status(404).json({ success: false, message: "Address not found" });
    }
    // Copy the fields into the order (a snapshot, like the items)
    const { fullName, phone, address, city, area, postalCode } = saved;
    shippingAddress = { fullName, phone, address, city, area, postalCode };
  }

  // Step 1: the order is made from the user's cart
  const cart = await Cart.findOne({ user: req.user._id });
  if (!cart || cart.items.length === 0) {
    return res.status(400).json({ success: false, message: "Your cart is empty" });
  }

  // Step 2: load the CURRENT product data (one query for all items)
  const products = await Product.find({ _id: { $in: cart.items.map((i) => i.product) } });
  const productById = new Map(products.map((p) => [p._id.toString(), p]));

  // Step 3: check every item and build the order lines.
  // We collect ALL problems first so the customer can fix them in one go.
  const dealMap = await getDealMap(products.map((p) => p._id));
  const { lines: orderItems, problems } = buildOrderLines(cart, productById, dealMap);

  if (problems.length > 0) {
    return res.status(409).json({
      success: false,
      message: "Some items in your cart cannot be ordered",
      problems,
    });
  }

  // Step 4: coupon (optional) and money
  const subtotal = round2(orderItems.reduce((sum, item) => sum + item.lineTotal, 0));

  if (subtotal < settings.order.minOrderAmount) {
    return res.status(400).json({
      success: false,
      message: `Minimum order amount is ${settings.order.minOrderAmount}`,
    });
  }

  let coupon = null;
  let discount = 0;
  if (result.data.couponCode) {
    coupon = await Coupon.findOne({ code: result.data.couponCode });
    // If the coupon is limited to some products, only those items count
    const eligibleSubtotal = getEligibleSubtotal(coupon, orderItems);
    const couponProblem = await getCouponError(coupon, eligibleSubtotal, req.user._id);
    if (couponProblem) {
      return res.status(400).json({ success: false, message: couponProblem });
    }
    discount = calculateDiscount(coupon, eligibleSubtotal);
  }

  // subtotal - discount (+ tax) + shipping fee (the same math as the coupon preview)
  const { shippingFee, tax, taxInclusive, total } = calculateTotals(subtotal, discount, settings);

  // Step 5: reduce the stock.
  // reserveItem() checks and subtracts in ONE atomic operation.
  // If two customers buy the last item at the same time, only one of them succeeds.
  const reserved = [];
  for (const item of orderItems) {
    if (!(await reserveItem(item))) {
      await restockItems(reserved); // undo the items we already took
      return res.status(409).json({
        success: false,
        message: `Sorry, "${item.name}" just went out of stock. Please review your cart.`,
      });
    }
    reserved.push(item);
  }

  // Step 5b: use up one redemption of the coupon.
  // Like the stock, this is ONE atomic operation: the check "usageCount < usageLimit"
  // and the +1 happen together, so the last redemption can't be used by two customers.
  if (coupon) {
    const claimed = await Coupon.updateOne(
      {
        _id: coupon._id,
        isActive: true,
        // usageLimit null = unlimited, otherwise usageCount must still be below it
        $or: [{ usageLimit: null }, { $expr: { $lt: ["$usageCount", "$usageLimit"] } }],
      },
      { $inc: { usageCount: 1 } }
    );

    if (claimed.modifiedCount === 0) {
      await restockItems(reserved); // undo the stock we already took
      return res.status(409).json({
        success: false,
        message: "Sorry, this coupon was just fully used. Please try again without it.",
      });
    }
  }

  // Step 6: save the order. If saving fails, give the stock back.
  let order;
  try {
    order = await Order.create({
      orderNumber: makeOrderNumber(),
      user: req.user._id,
      items: orderItems,
      shippingAddress,
      paymentMethod: result.data.paymentMethod,
      note: result.data.note,
      subtotal,
      couponCode: coupon?.code,
      discount,
      tax,
      taxInclusive,
      shippingFee,
      total,
    });
  } catch (err) {
    await restockItems(reserved);
    await releaseCoupon(coupon?.code); // give the coupon use back too
    throw err; // app.js error handler sends the 500
  }

  // Step 7: the cart did its job, empty it
  cart.items = [];
  await cart.save();

  // Online payment: get the gateway page. If the gateway is down the order still exists
  // (unpaid), and the customer can press "Pay now" again (POST /api/payments/init/:id).
  let gatewayUrl = null;
  if (order.paymentMethod === "online") {
    try {
      gatewayUrl = await startPayment(order, req.user);
    } catch (err) {
      console.error("Payment start failed:", err.message);
    }
  }

  res.status(201).json({ success: true, order, gatewayUrl });
};

// POST /api/orders/preview   body: { couponCode? }
// Shows what checkout WOULD charge, without touching stock, coupons or the cart.
// Uses the same rules and money math as createOrder, so the numbers always match.
// Problems are returned inside the response (not as errors), so the checkout page can
// still show the totals and tell the customer what to fix.
exports.previewOrder = async (req, res) => {
  const result = previewOrderSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);

  const cart = await Cart.findOne({ user: req.user._id });
  if (!cart || cart.items.length === 0) {
    return res.status(400).json({ success: false, message: "Your cart is empty" });
  }

  const products = await Product.find({ _id: { $in: cart.items.map((i) => i.product) } });
  const productById = new Map(products.map((p) => [p._id.toString(), p]));

  const dealMap = await getDealMap(products.map((p) => p._id));
  const { lines: items, problems } = buildOrderLines(cart, productById, dealMap);

  const subtotal = round2(items.reduce((sum, i) => sum + i.lineTotal, 0));

  let discount = 0;
  let couponError = null;
  if (result.data.couponCode) {
    const coupon = await Coupon.findOne({ code: result.data.couponCode });
    const eligibleSubtotal = getEligibleSubtotal(coupon, items);
    couponError = await getCouponError(coupon, eligibleSubtotal, req.user._id);
    if (!couponError) discount = calculateDiscount(coupon, eligibleSubtotal);
  }

  const settings = await getSettings();
  const totals = calculateTotals(subtotal, discount, settings);

  // Things that stop checkout, shown with the totals so the page can explain them
  if (settings.maintenance.enabled) problems.push({ message: settings.maintenance.message });
  if (subtotal < settings.order.minOrderAmount) {
    problems.push({ message: `Minimum order amount is ${settings.order.minOrderAmount}` });
  }

  res.json({
    success: true,
    preview: {
      items,
      ...totals, // subtotal, discount, tax, taxInclusive, shippingFee, total
      couponCode: result.data.couponCode && !couponError ? result.data.couponCode : null,
      couponError,
      // so the page can show "Add 250 more for free delivery"
      freeShippingOver: settings.shipping.freeShippingOver,
      standardShippingFee: settings.shipping.fee,
      minOrderAmount: settings.order.minOrderAmount,
      problems,
      canCheckout: items.length > 0 && problems.length === 0,
    },
  });
};

// GET /api/orders   (my orders)
exports.listMyOrders = async (req, res) => {
  const result = listOrdersSchema.safeParse(req.query);
  if (!result.success) return sendValidationError(res, result.error);
  const { page, limit, status } = result.data;

  const filter = { user: req.user._id }; // only MY orders
  if (status) filter.status = status;

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Order.countDocuments(filter),
  ]);

  res.json({ success: true, orders, pagination: paginationInfo(page, limit, total) });
};

// GET /api/orders/all   (admin: every customer's orders)
exports.listAllOrders = async (req, res) => {
  const result = listOrdersSchema.safeParse(req.query);
  if (!result.success) return sendValidationError(res, result.error);
  const { page, limit, status, deliveryMan, paymentStatus, paymentMethod } = result.data;

  const filter = {};
  if (status) filter.status = status;
  if (paymentStatus) filter.paymentStatus = paymentStatus;
  if (paymentMethod) filter.paymentMethod = paymentMethod;
  if (deliveryMan === "none") filter.deliveryMan = null;
  else if (deliveryMan) filter.deliveryMan = deliveryMan;

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .populate("user", "name email") // show who ordered
      .populate("deliveryMan", "name phone")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Order.countDocuments(filter),
  ]);

  res.json({ success: true, orders, pagination: paginationInfo(page, limit, total) });
};

// POST /api/orders/track   (PUBLIC: order number + the account email OR the order's phone number)
// Returns only what a customer needs to follow the delivery, no phone or full address.
// Wrong number and wrong email give the SAME 404, so nobody can find out which orders exist.
exports.trackOrder = async (req, res) => {
  const result = trackOrderSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);
  const { orderNumber, email, phone } = result.data;

  // "+8801711111111" and "01711111111" are the same phone: compare the last 10 digits
  const lastDigits = (value) => String(value ?? "").replace(/\D/g, "").slice(-10);

  const order = await Order.findOne({ orderNumber }).populate("user", "email");
  const matches = order && (email
    ? order.user && String(order.user.email).toLowerCase() === email
    : lastDigits(order.shippingAddress?.phone) === lastDigits(phone));
  if (!matches) {
    return res.status(404).json({
      success: false,
      message: "We could not find an order with those details",
    });
  }

  res.json({
    success: true,
    order: {
      orderNumber: order.orderNumber,
      status: order.status,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      subtotal: order.subtotal,
      discount: order.discount,
      shippingFee: order.shippingFee,
      total: order.total,
      city: order.shippingAddress?.city,
      items: order.items.map((i) => ({
        name: i.name,
        variantLabel: i.variantLabel,
        image: i.image,
        quantity: i.quantity,
        lineTotal: i.lineTotal,
      })),
    },
  });
};

// GET /api/orders/:id
exports.getOrder = async (req, res) => {
  const filter = { _id: req.params.id };
  // A customer can open only THEIR order. An admin can open any order.
  if (req.user.role !== "admin") filter.user = req.user._id;

  const order = await Order.findOne(filter);
  // Same 404 for "doesn't exist" and "not yours", so ids of other people's orders stay secret
  if (!order) {
    return res.status(404).json({ success: false, message: "Order not found" });
  }

  // The customer may see who is bringing the order, but only while it is on the way
  if (req.user.role !== "admin") {
    if (order.status === "out_for_delivery" && order.deliveryMan) {
      await order.populate("deliveryMan", "name phone");
    } else {
      order.deliveryMan = undefined;
    }
  }

  res.json({ success: true, order });
};

// PATCH /api/orders/:id/cancel   (customer cancels their own order)
exports.cancelOrder = async (req, res) => {
  // Check the status AND change it in ONE atomic step. If the customer double-clicks,
  // the second request finds no "pending/confirmed" order, so stock is returned only once.
  const order = await Order.findOneAndUpdate(
    { _id: req.params.id, user: req.user._id, status: { $in: CUSTOMER_CANCELLABLE } },
    { status: "cancelled" },
    { returnDocument: "after" }
  );

  if (!order) {
    // Find out WHY it failed, to give a useful message
    const exists = await Order.exists({ _id: req.params.id, user: req.user._id });
    return exists
      ? res.status(409).json({ success: false, message: "This order can no longer be cancelled" })
      : res.status(404).json({ success: false, message: "Order not found" });
  }

  await restockItems(order.items);
  await releaseCoupon(order.couponCode); // the customer may use the coupon again
  await flagRefund(order);
  if (order.paymentStatus === "paid" && order.paymentMethod === "online") order.paymentStatus = "refund_pending";
  res.json({ success: true, order });
};

// PATCH /api/orders/:id/status   (admin moves the order forward)
exports.updateOrderStatus = async (req, res) => {
  const result = updateStatusSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);
  const newStatus = result.data.status;

  const order = await Order.findById(req.params.id);
  if (!order) {
    return res.status(404).json({ success: false, message: "Order not found" });
  }

  // Is this change allowed? (see STATUS_FLOW in constants/order.js)
  if (!STATUS_FLOW[order.status].includes(newStatus)) {
    return res.status(400).json({
      success: false,
      message: `Cannot change status from "${order.status}" to "${newStatus}"`,
    });
  }

  // An online order must be paid before the shop starts working on it
  if (order.paymentMethod === "online" && order.paymentStatus !== "paid" && newStatus !== "cancelled") {
    return res.status(400).json({ success: false, message: "This online order is not paid yet" });
  }

  const changes = { status: newStatus };
  if (newStatus === "delivered") {
    // Cash on delivery: the money is collected when the order is delivered
    if (order.paymentMethod === "cod") changes.paymentStatus = "paid";
    changes.deliveredAt = new Date();
  }

  // "status: order.status" makes sure nobody changed it while we were checking
  // A new delivery attempt starts: forget why the last one failed
  if (newStatus === "out_for_delivery") changes.$unset = { failReason: 1 };

  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: order.status },
    changes,
    { returnDocument: "after" }
  );
  if (!updated) {
    return res
      .status(409)
      .json({ success: false, message: "Order was just updated by someone else. Try again." });
  }

  // Admin cancelled it, so the items go back on the shelf
  if (newStatus === "cancelled") {
    await restockItems(updated.items);
    await releaseCoupon(updated.couponCode);
    await flagRefund(updated);
    if (updated.paymentStatus === "paid" && updated.paymentMethod === "online") updated.paymentStatus = "refund_pending";
  }

  res.json({ success: true, order: updated });
};

// PATCH /api/orders/:id/refund   (admin)   body: { note? }
// The admin sent the money back from the SSLCommerz panel: record it.
// Only an online order in "refund_pending" can be marked, and only once (ONE atomic update).
exports.markRefunded = async (req, res) => {
  const result = refundSchema.safeParse(req.body ?? {});
  if (!result.success) return sendValidationError(res, result.error);

  const order = await Order.findOneAndUpdate(
    { _id: req.params.id, paymentMethod: "online", paymentStatus: "refund_pending" },
    { paymentStatus: "refunded", refundedAt: new Date(), refundNote: result.data.note || undefined },
    { returnDocument: "after" }
  );

  if (!order) {
    const exists = await Order.exists({ _id: req.params.id });
    return exists
      ? res.status(409).json({ success: false, message: "This order is not waiting for a refund" })
      : res.status(404).json({ success: false, message: "Order not found" });
  }

  res.json({ success: true, order });
};

// PATCH /api/orders/:id/assign   (admin)   body: { deliveryMan: "<userId>" | null }
// Chooses who delivers the order. null removes the delivery man again.
// Allowed only while the order is still to be delivered.
const ASSIGNABLE = ["confirmed", "processing", "out_for_delivery", "failed"];
exports.assignDeliveryMan = async (req, res) => {
  const result = assignDeliverySchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);
  const { deliveryMan } = result.data;

  // Choosing a delivery man needs the delivery team switched on. Removing one (null) is always allowed.
  if (deliveryMan && (await getSettings()).delivery?.panelEnabled !== true) {
    return res.status(403).json({ success: false, message: "Delivery team is turned off" });
  }

  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ success: false, message: "Order not found" });

  if (!ASSIGNABLE.includes(order.status)) {
    return res.status(400).json({
      success: false,
      message: `Can't change the delivery man of an order that is "${order.status}"`,
    });
  }

  if (deliveryMan) {
    const man = await User.findOne({ _id: deliveryMan, role: "delivery" });
    if (!man) return res.status(404).json({ success: false, message: "Delivery man not found" });
    if (man.isActive === false) {
      return res.status(400).json({ success: false, message: "This delivery man is inactive" });
    }
  }

  // "status: order.status" makes sure the order did not move on while we were checking
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: order.status },
    deliveryMan
      ? { deliveryMan, assignedAt: new Date() }
      : { deliveryMan: null, $unset: { assignedAt: 1 } },
    { returnDocument: "after" }
  ).populate("deliveryMan", "name phone");
  if (!updated) {
    return res
      .status(409)
      .json({ success: false, message: "Order was just updated by someone else. Try again." });
  }

  res.json({ success: true, order: updated });
};

// POST /api/landing/:slug/order   (PUBLIC guest checkout from a landing page, no login)
// Same safety rules as createOrder: price and stock come from the products, never from
// the client. The customer's name and phone are saved in shippingAddress, user stays null.
exports.createLandingOrder = async (req, res) => {
  const result = landingOrderSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);
  const { fullName, phone, address, items, note } = result.data;

  const landing = await LandingPage.findOne({ slug: req.params.slug, status: "published" });
  if (!landing) return res.status(404).json({ success: false, message: "Page not found" });

  const settings = await getSettings();
  if (settings.maintenance.enabled) {
    return res.status(503).json({ success: false, message: settings.maintenance.message });
  }

  // Only products of THIS page can be ordered. The same product + variant twice is added up.
  const allowed = new Set(landing.products.map(String));
  const wanted = new Map();
  for (const item of items) {
    if (!allowed.has(item.productId)) {
      return res.status(400).json({ success: false, message: "One of the products is not sold on this page" });
    }
    const key = `${item.productId}:${item.variantId ?? ""}`;
    const line = wanted.get(key);
    if (line) line.quantity += item.quantity;
    else wanted.set(key, { product: item.productId, variant: item.variantId ?? null, quantity: item.quantity });
  }

  const products = await Product.find({ _id: { $in: [...allowed] } });
  const productById = new Map(products.map((p) => [p._id.toString(), p]));
  const dealMap = await getDealMap(products.map((p) => p._id));
  // Reuse the cart rules by describing the order as a cart
  const { lines, problems } = buildOrderLines({ items: [...wanted.values()] }, productById, dealMap);
  if (problems.length > 0) {
    return res.status(409).json({ success: false, message: problems[0].message, problems });
  }

  const subtotal = round2(lines.reduce((sum, l) => sum + l.lineTotal, 0));
  if (subtotal < settings.order.minOrderAmount) {
    return res.status(400).json({
      success: false,
      message: `Minimum order amount is ${settings.order.minOrderAmount}`,
    });
  }
  // Combo discount: the best tier for the total number of items (the server decides, never the client)
  const itemCount = lines.reduce((sum, l) => sum + l.quantity, 0);
  const tier = bestTier(landing.discountTiers, itemCount, subtotal);
  const discount = tier ? tierAmount(tier, subtotal) : 0;
  const { shippingFee, tax, taxInclusive, total } = calculateTotals(subtotal, discount, settings);

  // Take the stock of every line first (atomic each). If one is short, give back what we took.
  const reserved = [];
  for (const line of lines) {
    if (!(await reserveItem(line))) {
      if (reserved.length) await restockItems(reserved);
      return res.status(409).json({ success: false, message: `Sorry, "${line.name}" just went out of stock.` });
    }
    reserved.push(line);
  }

  let order;
  try {
    order = await Order.create({
      orderNumber: makeOrderNumber(),
      user: null,
      source: "landing",
      landingPage: landing._id,
      items: lines,
      shippingAddress: { fullName, phone, address },
      paymentMethod: "cod",
      note,
      subtotal,
      discount,
      discountLabel: tier ? tierLabel(tier) : undefined,
      tax,
      taxInclusive,
      shippingFee,
      total,
    });
  } catch (err) {
    await restockItems(reserved);
    throw err;
  }

  // Only what the thank-you page needs (and what Facebook's Purchase event needs)
  res.status(201).json({
    success: true,
    order: {
      orderNumber: order.orderNumber,
      total: order.total,
      discount,
      items: lines.map((l) => ({ productId: String(l.product), quantity: l.quantity })),
    },
  });
};
