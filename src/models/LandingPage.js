const mongoose = require("mongoose");

// A sales page (/lp/<slug>) with its own order form, made for Facebook ads.
// Everything the visitor sees is edited by the admin. A section with no items is hidden.
const benefitSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, default: "", maxlength: 300 },
  },
  { _id: false }
);

const reviewSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    rating: { type: Number, min: 1, max: 5, default: 5 },
    text: { type: String, required: true, trim: true, maxlength: 400 },
    image: { type: String, trim: true, default: "" },
  },
  { _id: false }
);

const faqSchema = new mongoose.Schema(
  {
    question: { type: String, required: true, trim: true, maxlength: 200 },
    answer: { type: String, required: true, trim: true, maxlength: 600 },
  },
  { _id: false }
);

// "Buy minQty or more items, get value % (or a fixed amount) off"
const discountTierSchema = new mongoose.Schema(
  {
    minQty: { type: Number, required: true, min: 1 },
    type: { type: String, enum: ["percent", "fixed"], required: true },
    value: { type: Number, required: true, min: 0.01 },
  },
  { _id: false }
);

const landingPageSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 }, // admin-only label
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 100 },
    status: { type: String, enum: ["draft", "published"], default: "draft", index: true },

    // The products sold here (the admin sets the order). Price and stock always come from the
    // products themselves, never from the page.
    products: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Product" }],
      validate: [(list) => list.length >= 1 && list.length <= 10, "Choose 1 to 10 products"],
    },

    // ---- Hero ----
    heroTitle: { type: String, required: true, trim: true, maxlength: 160 },
    heroSubtitle: { type: String, trim: true, default: "", maxlength: 300 },
    heroImage: { type: String, trim: true, default: "" },
    videoUrl: { type: String, trim: true, default: "" }, // YouTube link
    ctaText: { type: String, trim: true, default: "অর্ডার করুন", maxlength: 40 },

    // ---- Sections ----
    gallery: { type: [String], default: [] },
    benefitsTitle: { type: String, trim: true, default: "", maxlength: 100 },
    benefits: { type: [benefitSchema], default: [] },
    reviews: { type: [reviewSchema], default: [] },
    faqs: { type: [faqSchema], default: [] },

    // ---- Offer ----
    offerText: { type: String, trim: true, default: "", maxlength: 120 }, // "আজই অর্ডারে ফ্রি ডেলিভারি"
    countdownEndsAt: { type: Date, default: null }, // null = no timer
    discountTiers: { type: [discountTierSchema], default: [] }, // combo discount

    // ---- Order form ----
    orderTitle: { type: String, trim: true, default: "অর্ডার করতে নিচের ফর্মটি পূরণ করুন", maxlength: 120 },
    thankYouMessage: {
      type: String,
      trim: true,
      default: "ধন্যবাদ! আপনার অর্ডার পেয়েছি। আমাদের প্রতিনিধি শীঘ্রই ফোন করে কনফার্ম করবেন।",
      maxlength: 300,
    },

    // ---- Tracking & SEO ----
    fbPixelId: { type: String, trim: true, default: "", match: /^\d{0,20}$/ },
    metaTitle: { type: String, trim: true, default: "", maxlength: 70 },
    metaDescription: { type: String, trim: true, default: "", maxlength: 170 },

    publishedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

landingPageSchema.index({ status: 1, updatedAt: -1 });

module.exports = mongoose.model("LandingPage", landingPageSchema);
