const Page = require("../models/Page");
const { slugify } = require("../utils/slug");
const { sanitizeHtml } = require("../utils/sanitizeHtml");
const { createPageSchema, updatePageSchema, listPagesSchema } = require("../validators/page.validator");
const sendValidationError = require("../utils/sendValidationError");
const escapeRegex = require("../utils/escapeRegex");

exports.listAdminPages = async (req, res) => {
  const parsed = listPagesSchema.safeParse(req.query);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  const { page, limit, status, search } = parsed.data;
  const filter = {};
  if (status) filter.status = status;
  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ title: pattern }, { slug: pattern }];
  }
  const [pages, total] = await Promise.all([
    Page.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit),
    Page.countDocuments(filter),
  ]);
  res.json({ success: true, pages, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
};

exports.getPublishedPage = async (req, res) => {
  const page = await Page.findOne({ slug: req.params.slug, status: "published" });
  if (!page) return res.status(404).json({ success: false, message: "Page not found" });
  page.content = sanitizeHtml(page.content);
  res.json({ success: true, page });
};

exports.createPage = async (req, res) => {
  const parsed = createPageSchema.safeParse(req.body);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  const data = parsed.data;
  const page = await Page.create({ ...data, slug: slugify(data.slug), publishedAt: data.status === "published" ? new Date() : null });
  res.status(201).json({ success: true, page });
};

exports.updatePage = async (req, res) => {
  const parsed = updatePageSchema.safeParse(req.body);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  const oldPage = await Page.findById(req.params.id);
  if (!oldPage) return res.status(404).json({ success: false, message: "Page not found" });
  const data = parsed.data;
  if (data.slug) data.slug = slugify(data.slug);
  let publishedAt = oldPage.publishedAt;
  if (data.status === "published" && oldPage.status !== "published") publishedAt = new Date();
  if (data.status === "draft") publishedAt = null;
  const page = await Page.findByIdAndUpdate(req.params.id, { ...data, publishedAt }, { returnDocument: "after", runValidators: true });
  res.json({ success: true, page });
};

exports.deletePage = async (req, res) => {
  const page = await Page.findByIdAndDelete(req.params.id);
  if (!page) return res.status(404).json({ success: false, message: "Page not found" });
  res.json({ success: true, message: "Page deleted" });
};

exports.listPublishedPages = async (req, res) => {
  const pages = await Page.find({ status: "published" }).select("title slug").sort({ title: 1 }).lean();
  res.json({ success: true, pages });
};
