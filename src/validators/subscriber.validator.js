const { z } = require("zod");

// Phone numbers are saved as digits only ("+880 1778-992080" -> "8801778992080").
// Bangladesh numbers typed locally (01XXXXXXXXX) get the 880 country code so the same number is never saved twice.
const normalizePhone = (value) => {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (/^01\d{9}$/.test(digits)) digits = `88${digits}`;
  return digits;
};

const createSubscriberSchema = z
  .object({
    email: z.string().trim().toLowerCase().email("Enter a valid email address").max(254).optional(),
    phone: z
      .string()
      .trim()
      .max(30)
      .transform(normalizePhone)
      .refine((digits) => digits.length >= 10 && digits.length <= 15, "Enter a valid phone number")
      .optional(),
  })
  .strict()
  .refine((data) => data.email || data.phone, "Enter an email address or a WhatsApp number");

const listSubscribersSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(100).optional().default(""),
});

module.exports = { createSubscriberSchema, listSubscribersSchema };
