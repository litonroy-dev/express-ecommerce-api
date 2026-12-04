const fs = require("fs/promises");
const path = require("path");
const Blog = require("../models/Blog");
const { BLOG_DIR, baseUrl } = require("../config/uploads");
const { hasImageSignature, removeFiles } = require("../utils/imageFile");
const { slugify } = require("../utils/slug");
const { sanitizeHtml } = require("../utils/sanitizeHtml");
const { createBlogSchema, updateBlogSchema } = require("../validators/blog.validator");
const sendValidationError = require("../utils/sendValidationError");

const removeOwnImage = async (url) => {
  const filename = url?.split("/uploads/blogs/")[1];
  if (filename && /^[a-f0-9]{32}\.(jpg|png|webp)$/.test(filename)) await fs.unlink(path.join(BLOG_DIR, filename)).catch(() => {});
};
const publicFields = "title slug excerpt coverImage category tags author status metaTitle metaDescription focusKeyword metaKeywords canonicalUrl ogTitle ogDescription noIndex noFollow publishedAt createdAt updatedAt";

exports.listPublished = async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(24, Math.max(1, Number.parseInt(req.query.limit, 10) || 9));
  const filter = { status: "published" };
  if (req.query.search) filter.$text = { $search: String(req.query.search).slice(0, 100) };
  if (req.query.category) filter.category = String(req.query.category).slice(0, 80);
  const [blogs, total] = await Promise.all([
    Blog.find(filter).select(publicFields).sort({ publishedAt: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Blog.countDocuments(filter),
  ]);
  res.json({ success: true, blogs, pagination: { total, page, limit, totalPages: Math.ceil(total / limit) } });
};

exports.getPublished = async (req, res) => {
  const blog = await Blog.findOne({ slug: req.params.slug, status: "published" });
  if (!blog) return res.status(404).json({ success: false, message: "Blog post not found" });
  blog.content = sanitizeHtml(blog.content);
  res.json({ success: true, blog });
};

exports.listAdmin = async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const filter = {};
  if (["draft", "published"].includes(req.query.status)) filter.status = req.query.status;
  if (req.query.search) filter.$or = ["title", "slug", "category"].map((key) => ({ [key]: { $regex: String(req.query.search).slice(0, 100), $options: "i" } }));
  const [blogs, total] = await Promise.all([Blog.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit), Blog.countDocuments(filter)]);
  res.json({ success: true, blogs, pagination: { total, page, limit, totalPages: Math.ceil(total / limit) } });
};

exports.uploadCover = async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'Send an image in the "image" field' });
  if (!(await hasImageSignature(req.file.path))) { await removeFiles([req.file]); return res.status(400).json({ success: false, message: "File is not a valid image" }); }
  res.status(201).json({ success: true, url: `${baseUrl()}/uploads/blogs/${req.file.filename}` });
};

exports.create = async (req, res) => {
  const parsed = createBlogSchema.safeParse(req.body);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  const data = parsed.data;
  const baseSlug = slugify(data.slug || data.title) || `post-${Date.now()}`;
  let slug = baseSlug;
  for (let attempt = 2; await Blog.exists({ slug }); attempt += 1) slug = `${baseSlug}-${attempt}`;
  const isPublished = data.status === "published";
  const blog = await Blog.create({ ...data, slug, publishedAt: isPublished ? new Date() : null });
  res.status(201).json({ success: true, blog });
};

exports.update = async (req, res) => {
  const parsed = updateBlogSchema.safeParse(req.body);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  const old = await Blog.findById(req.params.id);
  if (!old) return res.status(404).json({ success: false, message: "Blog post not found" });
  const data = parsed.data;
  if (data.title && !data.slug && data.title !== old.title) data.slug = slugify(data.title);
  if (data.slug && data.slug !== old.slug) {
    const base = slugify(data.slug);
    let candidate = base;
    for (let attempt = 2; await Blog.exists({ slug: candidate, _id: { $ne: old._id } }); attempt += 1) candidate = `${base}-${attempt}`;
    data.slug = candidate;
  }
  let publishedAt = old.publishedAt;
  if (data.status === "published" && old.status !== "published") publishedAt = new Date();
  if (data.status === "draft") publishedAt = null;
  const blog = await Blog.findByIdAndUpdate(req.params.id, { ...data, publishedAt }, { returnDocument: "after", runValidators: true });
  if (data.coverImage && data.coverImage !== old.coverImage) await removeOwnImage(old.coverImage);
  res.json({ success: true, blog });
};

exports.remove = async (req, res) => {
  const blog = await Blog.findByIdAndDelete(req.params.id);
  if (!blog) return res.status(404).json({ success: false, message: "Blog post not found" });
  await removeOwnImage(blog.coverImage);
  res.json({ success: true, message: "Blog post deleted" });
};
