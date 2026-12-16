// Life of an order, from first to last
exports.ORDER_STATUSES = [
  "pending", // customer placed the order
  "confirmed", // shop accepted it
  "processing", // packing the items
  "out_for_delivery", // delivery person has it
  "delivered", // customer received it
  "failed", // delivery man could not deliver (customer not reachable, refused...)
  "cancelled",
];

// Which status can change to which. Anything not listed here is NOT allowed.
// Example: a "delivered" order can never go back to "pending".
exports.STATUS_FLOW = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["processing", "cancelled"],
  processing: ["out_for_delivery", "cancelled"],
  out_for_delivery: ["delivered", "failed"],
  // after a failed delivery the admin tries again, or gives up (cancel puts the stock back)
  failed: ["out_for_delivery", "cancelled"],
  delivered: [],
  cancelled: [],
};

// A customer may cancel only before the shop starts packing
exports.CUSTOMER_CANCELLABLE = ["pending", "confirmed"];

// cod    = cash on delivery
// online = paid through the SSLCommerz gateway (card, bKash, Nagad...)
exports.PAYMENT_METHODS = ["cod", "online"];

// pending        = not paid yet
// paid           = money received
// failed         = the last online attempt failed or was cancelled (customer can retry)
// refund_pending = an online order that was paid, then cancelled: the admin must refund it
// refunded       = the admin sent the money back (marked by hand, see markRefunded)
exports.PAYMENT_STATUSES = ["pending", "paid", "failed", "refund_pending", "refunded"];

// An online order that is still unpaid after this many minutes is cancelled
// automatically and its stock goes back on the shelf.
exports.ONLINE_PAYMENT_TIMEOUT_MIN = 30;

// Delivery charge. Free when the cart total reaches FREE_SHIPPING_OVER.
// (Amounts are in your shop's currency.)
exports.SHIPPING_FEE = 60;
exports.FREE_SHIPPING_OVER = 1000;

// What a delivery man may do himself (admins can do everything in STATUS_FLOW).
// from -> allowed next statuses
exports.DELIVERY_FLOW = {
  processing: ["out_for_delivery"], // "Start delivery"
  out_for_delivery: ["delivered", "failed"],
};
