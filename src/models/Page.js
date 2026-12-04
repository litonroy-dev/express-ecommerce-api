const mongoose = require("mongoose");

const pageSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  slug: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 100 },
  content: { type: String, required: true },
  status: { type: String, enum: ["draft", "published"], default: "draft", index: true },
  metaTitle: { type: String, trim: true, default: "", maxlength: 70 },
  metaDescription: { type: String, trim: true, default: "", maxlength: 170 },
  publishedAt: { type: Date, default: null },
}, { timestamps: true });

pageSchema.index({ status: 1, updatedAt: -1 });

module.exports = mongoose.model("Page", pageSchema);
