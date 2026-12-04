const mongoose = require("mongoose");

const blogSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
  excerpt: { type: String, trim: true, default: "", maxlength: 320 },
  content: { type: String, required: true },
  coverImage: { type: String, trim: true, default: "" },
  category: { type: String, trim: true, default: "" },
  tags: { type: [String], default: [] },
  author: { type: String, trim: true, default: "" },
  status: { type: String, enum: ["draft", "published"], default: "draft", index: true },
  metaTitle: { type: String, trim: true, default: "", maxlength: 70 },
  metaDescription: { type: String, trim: true, default: "", maxlength: 170 },
  focusKeyword: { type: String, trim: true, default: "", maxlength: 100 },
  metaKeywords: { type: [String], default: [] },
  canonicalUrl: { type: String, trim: true, default: "", maxlength: 500 },
  ogTitle: { type: String, trim: true, default: "", maxlength: 100 },
  ogDescription: { type: String, trim: true, default: "", maxlength: 200 },
  noIndex: { type: Boolean, default: false },
  noFollow: { type: Boolean, default: false },
  publishedAt: { type: Date, default: null },
}, { timestamps: true });

blogSchema.index({ status: 1, publishedAt: -1 });
blogSchema.index({ title: "text", excerpt: "text", content: "text" });

module.exports = mongoose.model("Blog", blogSchema);
