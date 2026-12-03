const { z } = require("zod");

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Invalid product id");

const itemSchema = z.object({
  product: objectId,
  discountPercent: z
    .number("Discount must be a number")
    .int("Discount must be a whole number")
    .min(1, "Discount must be at least 1%")
    .max(90, "Discount can be 90% at most"),
});

// No .default() here (same reason as products): a PATCH must not reset fields.
const dealFields = z.object({
  title: z.string().trim().min(1, "Title is required").max(100),
  subtitle: z.string().trim().max(200).optional(),
  bannerImage: z.string().trim().url("Banner image must be a valid URL"),
  // accepts "2026-12-01T10:00" or an ISO date
  startsAt: z.coerce.date("Start time is not a valid date"),
  endsAt: z.coerce.date("End time is not a valid date"),
  items: z
    .array(itemSchema)
    .min(1, "Add at least one product")
    .max(200, "A flash deal can have 200 products at most")
    .refine((items) => new Set(items.map((i) => i.product)).size === items.length, {
      message: "The same product is added twice",
    }),
  isActive: z.boolean().optional(),
});

const createFlashDealSchema = dealFields;
const updateFlashDealSchema = dealFields
  .partial()
  .strict()
  .refine((d) => Object.keys(d).length > 0, { message: "Nothing to update" });

module.exports = { createFlashDealSchema, updateFlashDealSchema };
