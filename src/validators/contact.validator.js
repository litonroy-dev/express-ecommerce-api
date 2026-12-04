const { z } = require("zod");

const createContactRequestSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().max(30).optional().default(""),
  subject: z.string().trim().min(1).max(150),
  message: z.string().trim().min(10).max(5000),
}).strict();

const listContactRequestsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(25),
});

module.exports = { createContactRequestSchema, listContactRequestsSchema };
