const crypto = require("crypto");
const Order = require("../models/Order");
const Payment = require("../models/Payment");
const { isConfigured, createSession, validatePayment } = require("../utils/sslcommerz");
const { round2 } = require("../utils/quantity");

const apiUrl = (path) => `${process.env.BASE_URL || "http://localhost:5000"}/api/payments${path}`;
const clientUrl = () => process.env.CLIENT_URL || "http://localhost:3000";

// Starts one payment attempt for an order and returns the gateway page URL.
// Used when the order is created, and again by "Pay now" / retry.
exports.startPayment = async (order, user) => {
  const tranId = `${order.orderNumber}-${crypto.randomBytes(3).toString("hex")}`;
  const amount = round2(order.total); // always from the DB, never from the client

  const { gatewayUrl, sessionKey } = await createSession({
    tranId,
    amount,
    order,
    customer: {
      name: order.shippingAddress.fullName,
      email: user.email,
      phone: order.shippingAddress.phone,
      address: order.shippingAddress.address,
      city: order.shippingAddress.city,
      postcode: order.shippingAddress.postalCode,
    },
    urls: {
      success: apiUrl("/success"),
      fail: apiUrl("/fail"),
      cancel: apiUrl("/cancel"),
      ipn: apiUrl("/ipn"),
    },
  });

  await Payment.create({ order: order._id, tranId, amount, gatewaySessionKey: sessionKey });
  await Order.updateOne({ _id: order._id }, { transactionId: tranId });
  return gatewayUrl;
};

// Decides if a payment is really paid, and if so marks the order paid.
// Safe to call many times for the same payment (the gateway may send the IPN twice,
// and the success redirect + the IPN both arrive): only the FIRST call changes anything.
// Returns the Order, or null when the payment is not valid.
const confirmPayment = async (body) => {
  const { tran_id: tranId, val_id: valId } = body || {};
  if (typeof tranId !== "string" || typeof valId !== "string") return null;

  const payment = await Payment.findOne({ tranId });
  if (!payment) return null;
  if (payment.status === "paid") return Order.findById(payment.order); // already done

  // Ask the gateway itself. Never trust the posted form.
  const check = await validatePayment(valId);
  if (!check || !["VALID", "VALIDATED"].includes(check.status)) return null;

  const order = await Order.findById(payment.order);
  if (!order) return null;

  // The gateway must confirm OUR transaction, the right amount, in BDT
  const sameTran = check.tran_id === payment.tranId;
  const sameAmount = Math.abs(Number(check.amount) - payment.amount) < 0.01;
  const sameCurrency = (check.currency_type || check.currency) === "BDT";
  if (!sameTran || !sameAmount || !sameCurrency) return null;

  // Flip the payment to "paid" in ONE atomic step: if two requests arrive together,
  // only one of them gets the document back.
  const claimed = await Payment.findOneAndUpdate(
    { _id: payment._id, status: { $ne: "paid" } },
    {
      status: "paid",
      gatewayValId: valId,
      bankTranId: check.bank_tran_id,
      cardType: check.card_type,
      paidAt: new Date(),
      raw: check,
    },
    { returnDocument: "after" }
  );
  if (!claimed) return Order.findById(payment.order);

  // The order was cancelled (e.g. the 30 minutes ran out) before the money arrived:
  // keep the money record and let the admin refund it.
  const paidStatus = order.status === "cancelled" ? "refund_pending" : "paid";
  return Order.findOneAndUpdate(
    { _id: order._id, paymentStatus: { $in: ["pending", "failed"] } },
    { paymentStatus: paidStatus, transactionId: tranId, gatewayValId: valId, paidAt: new Date() },
    { returnDocument: "after" }
  ).then((o) => o || Order.findById(order._id));
};

// POST /api/payments/init/:orderId   (logged in)
// "Pay now" for an online order that is not paid yet (also the retry after a failed payment)
exports.initPayment = async (req, res) => {
  if (!isConfigured()) {
    return res.status(503).json({ success: false, message: "Online payment is not available" });
  }

  const order = await Order.findOne({ _id: req.params.id, user: req.user._id });
  if (!order) return res.status(404).json({ success: false, message: "Order not found" });

  if (order.paymentMethod !== "online") {
    return res.status(400).json({ success: false, message: "This order is not an online payment order" });
  }
  if (order.status !== "pending" || !["pending", "failed"].includes(order.paymentStatus)) {
    return res.status(409).json({ success: false, message: "This order can no longer be paid" });
  }

  try {
    const gatewayUrl = await exports.startPayment(order, req.user);
    res.json({ success: true, gatewayUrl });
  } catch (err) {
    console.error("Payment start failed:", err.message);
    res.status(502).json({ success: false, message: "Could not reach the payment gateway. Please try again." });
  }
};

// GET /api/payments/mock/:tranId   (development only, see routes)
// A tiny fake "gateway page" with three buttons. Each button POSTs to our own callback,
// exactly like SSLCommerz would, so the whole flow can be tested without the real gateway.
exports.mockPage = async (req, res) => {
  const payment = await Payment.findOne({ tranId: req.params.tranId, status: "initiated" }).populate(
    "order",
    "orderNumber"
  );
  if (!payment) return res.status(404).send("Payment not found or already finished");

  const button = (action, label, color, withValId) => `
    <form method="POST" action="/api/payments/${action}">
      <input type="hidden" name="tran_id" value="${payment.tranId}">
      ${withValId ? `<input type="hidden" name="val_id" value="MOCK-${payment.tranId}">` : ""}
      <button style="background:${color}">${label}</button>
    </form>`;

  // helmet's default "form-action 'self'" makes Chrome block the redirect to the frontend
  // that follows the form submit. Allow our own frontend on this one test page.
  res.set(
    "Content-Security-Policy",
    `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${new URL(clientUrl()).origin}`
  );

  res.type("html").send(`<!doctype html><meta charset="utf-8"><title>Mock payment</title>
<body style="font-family:sans-serif;max-width:360px;margin:60px auto;text-align:center">
  <h2>Mock payment gateway</h2>
  <p>Test mode: no real money is used.</p>
  <p>Order <b>${payment.order.orderNumber}</b><br>Amount <b>BDT ${payment.amount.toFixed(2)}</b></p>
  <style>button{width:100%;padding:12px;margin:6px 0;border:0;border-radius:6px;color:#fff;font-size:16px;cursor:pointer}</style>
  ${button("success", "Pay (success)", "#16a34a", true)}
  ${button("fail", "Fail", "#dc2626", false)}
  ${button("cancel", "Cancel", "#6b7280", false)}
</body>`);
};

// POST /api/payments/ipn   (public, called by SSLCommerz server -> our server)
// This is the reliable signal: it arrives even if the customer closes the browser.
exports.ipn = async (req, res) => {
  try {
    await confirmPayment(req.body);
  } catch (err) {
    console.error("IPN error:", err.message);
    return res.status(500).end(); // the gateway will try again later
  }
  res.status(200).end();
};

// The customer's browser comes back from the gateway with a POST. We turn it into a
// redirect to the frontend: /payment/<result>?order=<orderNumber>&id=<orderId>
// "id" lets the page call GET /api/orders/:id directly (it needs the id, not the number).
const redirectToClient = (res, result, order) => {
  const url = new URL(`${clientUrl()}/payment/${result}`);
  if (order?.orderNumber) url.searchParams.set("order", order.orderNumber);
  if (order?._id) url.searchParams.set("id", String(order._id));
  res.redirect(303, url.toString());
};

// POST /api/payments/success
exports.success = async (req, res) => {
  let order = null;
  try {
    // Checking here too means it also works when the IPN can't reach us (local development)
    order = await confirmPayment(req.body);
  } catch (err) {
    console.error("Payment success handler error:", err.message);
  }
  if (order && ["paid", "refund_pending"].includes(order.paymentStatus)) {
    return redirectToClient(res, "success", order);
  }
  // The gateway said "success" but we could not confirm it: show the customer the order
  // as it really is (the IPN may still confirm it a moment later).
  const payment = await Payment.findOne({ tranId: req.body?.tran_id }).populate("order", "orderNumber");
  redirectToClient(res, "failed", payment?.order);
};

const markUnpaid = (paymentStatus) => async (req, res) => {
  const payment = await Payment.findOneAndUpdate(
    { tranId: String(req.body?.tran_id || ""), status: "initiated" },
    { status: paymentStatus }
  ).populate("order", "orderNumber paymentStatus");

  // The customer can try again, so the order goes to "failed" (not cancelled)
  if (payment?.order && payment.order.paymentStatus === "pending") {
    await Order.updateOne({ _id: payment.order._id, paymentStatus: "pending" }, { paymentStatus: "failed" });
  }
  redirectToClient(res, paymentStatus === "cancelled" ? "cancelled" : "failed", payment?.order);
};

// POST /api/payments/fail, /api/payments/cancel
exports.fail = markUnpaid("failed");
exports.cancel = markUnpaid("cancelled");
