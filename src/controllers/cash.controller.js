const User = require("../models/User");
const Order = require("../models/Order");
const CashSettlement = require("../models/CashSettlement");
const { getBalances } = require("../utils/cash");
const { round2 } = require("../utils/quantity");
const sendValidationError = require("../utils/sendValidationError");
const { createSettlementSchema } = require("../validators/cash.validator");

const MAN_FIELDS = "name phone email isActive";

// GET /api/admin/cash
// One line per delivery man: how much he collected, handed over, and still owes.
exports.listCash = async (req, res) => {
  const men = await User.find({ role: "delivery" }).select(MAN_FIELDS).sort({ name: 1 });
  const balances = await getBalances(men.map((m) => m._id));

  const rows = men.map((m) => ({ ...m.toJSON(), ...balances.get(String(m._id)) }));
  // Those who owe the most come first
  rows.sort((a, b) => b.due - a.due);

  res.json({
    success: true,
    totals: {
      collected: round2(rows.reduce((s, r) => s + r.collected, 0)),
      settled: round2(rows.reduce((s, r) => s + r.settled, 0)),
      due: round2(rows.reduce((s, r) => s + r.due, 0)),
    },
    deliveryMen: rows,
  });
};

// GET /api/admin/cash/:id    (:id = delivery man id)
// His balance, the orders he delivered (latest 50) and every payment he handed over.
exports.getCash = async (req, res) => {
  const man = await User.findOne({ _id: req.params.id, role: "delivery" }).select(MAN_FIELDS);
  if (!man) return res.status(404).json({ success: false, message: "Delivery man not found" });

  const [balances, orders, settlements] = await Promise.all([
    getBalances([man._id]),
    Order.find({ deliveryMan: man._id, status: "delivered", paymentMethod: "cod" })
      .select("orderNumber total deliveredAt shippingAddress.fullName")
      .sort({ deliveredAt: -1 })
      .limit(50),
    CashSettlement.find({ deliveryMan: man._id })
      .populate("receivedBy", "name")
      .sort({ createdAt: -1 })
      .limit(50),
  ]);

  res.json({
    success: true,
    deliveryMan: { ...man.toJSON(), ...balances.get(String(man._id)) },
    orders,
    settlements,
  });
};

// POST /api/admin/cash/:id/settlements   body: { amount, note? }
// The admin received this much cash from the delivery man.
exports.createSettlement = async (req, res) => {
  const result = createSettlementSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);
  const amount = round2(result.data.amount);
  const { note } = result.data;

  const man = await User.findOne({ _id: req.params.id, role: "delivery" }).select(MAN_FIELDS);
  if (!man) return res.status(404).json({ success: false, message: "Delivery man not found" });

  const { due } = (await getBalances([man._id])).get(String(man._id));
  // Can't receive more than he owes (the 0.01 margin only forgives rounding)
  if (amount > due + 0.01) {
    return res.status(400).json({
      success: false,
      message: due > 0 ? `He only owes ${due}. You can't receive more than that.` : "He does not owe any cash",
    });
  }

  const settlement = await CashSettlement.create({
    deliveryMan: man._id,
    amount,
    note,
    receivedBy: req.user._id,
  });

  res.status(201).json({
    success: true,
    message: "Payment recorded",
    settlement,
    due: round2(due - amount),
  });
};
