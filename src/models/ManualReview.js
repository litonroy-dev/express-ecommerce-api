const mongoose = require("mongoose");

// A customer testimonial entered by an admin (kept separate from purchase-verified reviews).
const manualReviewSchema = new mongoose.Schema(
  {
    customerName: { type: String, required: true, trim: true, maxlength: 100 },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, required: true, trim: true, maxlength: 1000 },
    productName: { type: String, trim: true, maxlength: 100, default: "" },
    isFeatured: { type: Boolean, default: false },
  },
  { timestamps: true }
);

manualReviewSchema.index({ isFeatured: 1, createdAt: -1 });

module.exports = mongoose.model("ManualReview", manualReviewSchema);
