const ContactRequest = require("../models/ContactRequest");
const {
  createContactRequestSchema,
  listContactRequestsSchema,
} = require("../validators/contact.validator");
const sendValidationError = require("../utils/sendValidationError");

exports.createContactRequest = async (req, res) => {
  const result = createContactRequestSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);

  const contactRequest = await ContactRequest.create(result.data);
  res.status(201).json({
    success: true,
    message: "Your message has been sent successfully",
    request: contactRequest,
  });
};

exports.listContactRequests = async (req, res) => {
  const result = listContactRequestsSchema.safeParse(req.query);
  if (!result.success) return sendValidationError(res, result.error);
  const { page, limit } = result.data;

  const [requests, total] = await Promise.all([
    ContactRequest.find()
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    ContactRequest.countDocuments(),
  ]);

  res.json({
    success: true,
    requests,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
};
