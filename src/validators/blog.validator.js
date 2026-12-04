const { z } = require("zod");
const { sanitizeHtml } = require("../utils/sanitizeHtml");

const fields = z.object({
  title: z.string().trim().min(2).max(160),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(180).optional(),
  excerpt: z.string().trim().max(320).optional(),
  content: z.string().max(80000).transform(sanitizeHtml).refine(Boolean, "Content is required"),
  coverImage: z.string().trim().max(1000).optional(),
  category: z.string().trim().max(80).optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(12).optional(),
  author: z.string().trim().max(80).optional(),
  status: z.enum(["draft", "published"]).optional(),
  metaTitle: z.string().trim().max(70).optional(),
  metaDescription: z.string().trim().max(170).optional(),
  focusKeyword: z.string().trim().max(100).optional(),
  metaKeywords: z.array(z.string().trim().min(1).max(60)).max(15).optional(),
  canonicalUrl: z.union([z.string().trim().url().max(500), z.literal("")]).optional(),
  ogTitle: z.string().trim().max(100).optional(),
  ogDescription: z.string().trim().max(200).optional(),
  noIndex: z.boolean().optional(),
  noFollow: z.boolean().optional(),
});

exports.createBlogSchema = fields;
exports.updateBlogSchema = fields.partial().strict().refine((data) => Object.keys(data).length > 0, { message: "Nothing to update" });
