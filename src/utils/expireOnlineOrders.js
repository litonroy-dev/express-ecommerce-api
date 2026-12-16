const Order = require("../models/Order");
const { restockItems } = require("../controllers/order.controller");
const { releaseCoupon } = require("./coupon");
const { ONLINE_PAYMENT_TIMEOUT_MIN } = require("../constants/order");

// Cancels online orders that were not paid in time and gives their stock + coupon back.
// Each order is claimed with ONE atomic update, so it is restocked exactly once
// even if two servers run this at the same moment.
const expireUnpaidOnlineOrders = async () => {
  const cutoff = new Date(Date.now() - ONLINE_PAYMENT_TIMEOUT_MIN * 60 * 1000);
  const filter = {
    paymentMethod: "online",
    paymentStatus: { $in: ["pending", "failed"] },
    status: "pending",
    createdAt: { $lt: cutoff },
  };

  const ids = await Order.find(filter).distinct("_id");
  let count = 0;
  for (const id of ids) {
    const order = await Order.findOneAndUpdate(
      { ...filter, _id: id },
      { status: "cancelled" },
      { returnDocument: "after" }
    );
    if (!order) continue; // someone paid or cancelled it meanwhile
    await restockItems(order.items);
    await releaseCoupon(order.couponCode);
    count++;
  }
  return count;
};

// Runs the check every 5 minutes while the server is up
exports.startExpireJob = () => {
  const run = () =>
    expireUnpaidOnlineOrders()
      .then((n) => n && console.log(`Cancelled ${n} unpaid online order(s)`))
      .catch((err) => console.error("Expire job failed:", err.message));
  run();
  setInterval(run, 5 * 60 * 1000).unref();
};
