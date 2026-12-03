const { z } = require("zod");

const listManualReviewsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const manualReviewFields = z.object({
  customerName: z.string().trim().min(1, "Customer name is required").max(100),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(1, "Review text is required").max(1000),
  productName: z.string().trim().max(100).optional(),
  isFeatured: z.boolean().optional(),
});

const createManualReviewSchema = manualReviewFields.strict();
const updateManualReviewSchema = manualReviewFields
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: "Nothing to update" });

module.exports = { listManualReviewsSchema, createManualReviewSchema, updateManualReviewSchema };
