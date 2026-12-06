const { z } = require("zod");

// Body of POST /api/admin/cash/:id/settlements
const createSettlementSchema = z.object({
  // 2 decimals at most, so the books never get values like 0.1000000001
  amount: z
    .number("Amount must be a number")
    .positive("Amount must be more than 0")
    .max(10_000_000)
    .refine((n) => Math.round(n * 100) === n * 100 || Math.abs(Math.round(n * 100) - n * 100) < 1e-6, {
      message: "At most 2 decimal places",
    }),
  note: z.string().trim().max(200).optional(),
});

module.exports = { createSettlementSchema };
