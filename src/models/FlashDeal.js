const mongoose = require("mongoose");

// One product inside a flash deal, with its own discount.
const itemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    // Taken off the product's normal price (variants too). 1 to 90.
    discountPercent: { type: Number, required: true, min: 1, max: 90 },
  },
  { _id: false }
);

// A time-limited sale ("Flash deal"), managed by the admin.
// It is LIVE when: isActive && startsAt <= now < endsAt (see utils/flashDeal.js).
const flashDealSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    subtitle: { type: String, trim: true, default: "" },
    bannerImage: { type: String, required: true }, // image URL, shown on the flash deal page
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    items: { type: [itemSchema], default: [] },
    // false = switched off by the admin (even inside its time window)
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

flashDealSchema.index({ isActive: 1, startsAt: 1, endsAt: 1 });
flashDealSchema.index({ "items.product": 1 });

module.exports = mongoose.model("FlashDeal", flashDealSchema);
