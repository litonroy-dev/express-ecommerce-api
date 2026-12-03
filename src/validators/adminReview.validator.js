const { z } = require("zod");

const listAdminReviewsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const featureReviewSchema = z.object({ isFeatured: z.boolean() }).strict();

module.exports = { listAdminReviewsSchema, featureReviewSchema };
