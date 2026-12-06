const mongoose = require("mongoose");

// One time a delivery man handed cash (COD money) over to the shop.
// What he still owes = (COD total of orders he delivered) - (sum of his settlements).
// Records are never edited or deleted: a wrong entry is fixed by a new, correct one,
// so the history always adds up.
const cashSettlementSchema = new mongoose.Schema(
  {
    deliveryMan: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    amount: { type: Number, required: true, min: 0.01 },
    // The admin who received the money
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    note: { type: String, trim: true, maxlength: 200 },
  },
  { timestamps: true }
);

cashSettlementSchema.index({ deliveryMan: 1, createdAt: -1 });

module.exports = mongoose.model("CashSettlement", cashSettlementSchema);
