const mongoose = require("mongoose");

// One row per payment ATTEMPT. An order can have several (the customer may try again
// after a failed payment). We keep the gateway's full answer, so a dispute or a refund
// can always be checked later.
const paymentSchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    gateway: { type: String, default: "sslcommerz" },
    // Our own unique id for this attempt. The gateway sends it back to us.
    tranId: { type: String, required: true, unique: true },
    amount: { type: Number, required: true },
    currency: { type: String, default: "BDT" },
    status: {
      type: String,
      enum: ["initiated", "paid", "failed", "cancelled"],
      default: "initiated",
    },
    gatewaySessionKey: { type: String },
    gatewayValId: { type: String }, // set when the gateway says the money was paid
    bankTranId: { type: String },
    cardType: { type: String }, // e.g. "BKASH-BKash", "VISA-Dutch Bangla"
    paidAt: { type: Date },
    // The gateway's validation answer, kept as proof
    raw: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Payment", paymentSchema);
