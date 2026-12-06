const { z } = require("zod");
const { objectId } = require("./common");
const { addressFields } = require("./address.validator");

const slug = z.string().trim().toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers, and hyphens for the page URL")
  .max(100);

const text = (max, fallback = "") => z.string().trim().max(max).default(fallback);

const fields = z.object({
  title: z.string().trim().min(2).max(120),
  slug,
  status: z.enum(["draft", "published"]).default("draft"),
  products: z.array(objectId).min(1, "Choose at least one product").max(10, "At most 10 products")
    .refine((ids) => new Set(ids).size === ids.length, "A product can be added only once"),

  heroTitle: z.string().trim().min(2).max(160),
  heroSubtitle: text(300),
  heroImage: text(500),
  videoUrl: text(300),
  ctaText: text(40, "অর্ডার করুন"),

  gallery: z.array(z.string().trim().min(1).max(500)).max(12).default([]),
  benefitsTitle: text(100),
  benefits: z.array(z.object({
    title: z.string().trim().min(1).max(100),
    description: text(300),
  })).max(12).default([]),
  reviews: z.array(z.object({
    name: z.string().trim().min(1).max(60),
    rating: z.coerce.number().int().min(1).max(5).default(5),
    text: z.string().trim().min(1).max(400),
    image: text(500),
  })).max(20).default([]),
  faqs: z.array(z.object({
    question: z.string().trim().min(1).max(200),
    answer: z.string().trim().min(1).max(600),
  })).max(20).default([]),

  discountTiers: z.array(z.object({
    minQty: z.coerce.number().positive().max(1000),
    type: z.enum(["percent", "fixed"]),
    value: z.coerce.number().positive().max(1000000),
  }).refine((t) => t.type !== "percent" || t.value <= 90, { message: "Percent discount can be at most 90", path: ["value"] }))
    .max(6, "At most 6 discount tiers")
    .refine((tiers) => new Set(tiers.map((t) => t.minQty)).size === tiers.length, "Two tiers cannot have the same quantity")
    .default([]),

  offerText: text(120),
  countdownEndsAt: z.coerce.date().nullable().default(null),

  orderTitle: text(120, "অর্ডার করতে নিচের ফর্মটি পূরণ করুন"),
  thankYouMessage: text(300, "ধন্যবাদ! আপনার অর্ডার পেয়েছি। আমাদের প্রতিনিধি শীঘ্রই ফোন করে কনফার্ম করবেন।"),

  fbPixelId: z.string().trim().regex(/^\d{0,20}$/, "Pixel ID must be digits only").default(""),
  metaTitle: text(70),
  metaDescription: text(170),
});

const createLandingSchema = fields;
const updateLandingSchema = fields.partial().strict().refine(
  (data) => Object.keys(data).length > 0,
  { message: "Nothing to update" }
);

const listLandingSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(25),
  status: z.enum(["draft", "published"]).optional(),
  search: z.string().trim().max(100).optional(),
});

// Body of POST /api/landing/:slug/order  (guest order: no login)
const landingOrderSchema = z.object({
  fullName: addressFields.fullName,
  phone: addressFields.phone,
  address: addressFields.address,
  items: z.array(z.object({
    productId: objectId,
    variantId: objectId.optional(),
    quantity: z.coerce.number().positive().max(1000),
  })).min(1, "Choose at least one product").max(10),
  note: z.string().trim().max(300).optional(),
});

module.exports = { createLandingSchema, updateLandingSchema, listLandingSchema, landingOrderSchema };
