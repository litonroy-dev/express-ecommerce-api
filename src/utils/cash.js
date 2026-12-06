const mongoose = require("mongoose");
const Order = require("../models/Order");
const CashSettlement = require("../models/CashSettlement");
const { round2 } = require("./quantity");

// Cash balance of delivery men.
//   collected = COD total of the orders they delivered
//   settled   = money they already handed to the shop
//   due       = collected - settled  (what they still have to give)
// manIds: array of ids, or undefined for every delivery man.
// Returns a Map: id string -> { collected, delivered, settled, due, lastSettledAt }
exports.getBalances = async (manIds) => {
  const ids = manIds?.map((id) => new mongoose.Types.ObjectId(String(id)));
  const orderMatch = {
    status: "delivered",
    paymentMethod: "cod",
    deliveryMan: ids ? { $in: ids } : { $ne: null },
  };
  const settleMatch = ids ? { deliveryMan: { $in: ids } } : {};

  const [orders, settlements] = await Promise.all([
    Order.aggregate([
      { $match: orderMatch },
      { $group: { _id: "$deliveryMan", collected: { $sum: "$total" }, delivered: { $sum: 1 } } },
    ]),
    CashSettlement.aggregate([
      { $match: settleMatch },
      { $group: { _id: "$deliveryMan", settled: { $sum: "$amount" }, lastSettledAt: { $max: "$createdAt" } } },
    ]),
  ]);

  const map = new Map();
  const row = (id) => {
    const key = String(id);
    if (!map.has(key)) map.set(key, { collected: 0, delivered: 0, settled: 0, due: 0, lastSettledAt: null });
    return map.get(key);
  };
  for (const o of orders) Object.assign(row(o._id), { collected: o.collected, delivered: o.delivered });
  for (const s of settlements) Object.assign(row(s._id), { settled: s.settled, lastSettledAt: s.lastSettledAt });
  for (const key of ids ? ids.map(String) : []) row(key); // men with no activity still get a row

  for (const r of map.values()) {
    r.collected = round2(r.collected);
    r.settled = round2(r.settled);
    r.due = round2(r.collected - r.settled);
  }
  return map;
};
