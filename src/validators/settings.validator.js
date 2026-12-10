const { z } = require("zod");
const { PAYMENT_METHODS } = require("../constants/order");
const { sanitizeHtml } = require("../utils/sanitizeHtml");

// Empty string is allowed so the admin can clear a field.
const url = z.union([z.literal(""), z.string().trim().url("Must be a valid URL")]);
const text = (max) => z.string().trim().max(max);

// Body of PATCH /api/admin/settings. Every field is optional: send only what changed.
// Groups (contact, shipping...) are merged field by field, so { shipping: { fee: 80 } }
// does not erase freeShippingOver.
const updateSettingsSchema = z
  .object({
    storeName: z.string().trim().min(1, "Store name is required").max(100),
    tagline: text(200),
    logo: url,
    favicon: url,
    shareImage: url,

    contact: z
      .object({
        email: z.union([z.literal(""), z.string().trim().email("Invalid email")]),
        phone: text(30),
        whatsapp: text(30),
        address: text(300),
        openingHours: text(100),
      })
      .partial(),

    social: z.object({ facebook: url, instagram: url, youtube: url, twitter: url }).partial(),

    currency: z
      .object({
        code: z.string().trim().min(2).max(5),
        symbol: z.string().trim().min(1).max(5),
        position: z.enum(["before", "after"]),
      })
      .partial(),

    shipping: z
      .object({
        fee: z.number().min(0),
        freeShippingOver: z.number().min(0),
        estimatedDelivery: text(100),
      })
      .partial(),

    delivery: z.object({ panelEnabled: z.boolean() }).partial(),

    tax: z
      .object({
        enabled: z.boolean(),
        label: z.string().trim().min(1).max(20),
        ratePercent: z.number().min(0).max(100),
        inclusive: z.boolean(),
      })
      .partial(),

    order: z
      .object({
        minOrderAmount: z.number().min(0),
        paymentMethods: z
          .array(z.enum(PAYMENT_METHODS))
          .min(1, "Keep at least one payment method"),
      })
      .partial(),

    maintenance: z.object({ enabled: z.boolean(), message: text(300) }).partial(),

    seo: z
      .object({
        metaTitle: text(70),
        metaDescription: text(200),
        homeContent: z.string().max(30000, "Homepage SEO content is too long").transform((value) => sanitizeHtml(value)),
      })
      .partial(),
  })
  .partial();

module.exports = { updateSettingsSchema };
