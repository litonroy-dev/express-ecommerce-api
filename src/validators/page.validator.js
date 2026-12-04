const { z } = require("zod");
const { sanitizeHtml } = require("../utils/sanitizeHtml");

const RESERVED_SLUGS = new Set([
  "contact-us", "products", "categories", "blog", "cart", "checkout", "account",
  "orders", "track-order", "wishlist", "login", "register", "verify-email",
  "forgot-password", "reset-password", "admin", "api", "flash-deals", "otp-verification",
]);

const slug = z.string().trim().toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers, and hyphens for the page URL")
  .max(100)
  .refine((value) => !RESERVED_SLUGS.has(value), "This URL is reserved by the store");

const fields = z.object({
  title: z.string().trim().min(2).max(120),
  slug,
  content: z.string().max(80000).transform(sanitizeHtml).refine(Boolean, "Page content is required"),
  status: z.enum(["draft", "published"]).default("draft"),
  metaTitle: z.string().trim().max(70).default(""),
  metaDescription: z.string().trim().max(170).default(""),
});

const updatePageSchema = fields.partial().strict().refine(
  (data) => Object.keys(data).length > 0,
  { message: "Nothing to update" }
);

const listPagesSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(25),
  status: z.enum(["draft", "published"]).optional(),
  search: z.string().trim().max(100).optional(),
});

module.exports = { createPageSchema: fields, updatePageSchema, listPagesSchema };
