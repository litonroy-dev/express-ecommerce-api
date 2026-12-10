const Subscriber = require("../models/Subscriber");
const { createSubscriberSchema, listSubscribersSchema } = require("../validators/subscriber.validator");
const sendValidationError = require("../utils/sendValidationError");

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Public: footer "Weekly Offers" form.
// The answer is the same whether the person was new or already on the list, so nobody can use this form
// to find out who is subscribed.
exports.subscribe = async (req, res) => {
  const result = createSubscriberSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);
  const { email, phone } = result.data;

  const message = "Thanks for subscribing! We will send you our best offers.";
  try {
    const existing = await Subscriber.findOne({
      $or: [...(email ? [{ email }] : []), ...(phone ? [{ phone }] : [])],
    });
    if (existing) {
      // Same person coming back with another detail: keep it, but never overwrite what is saved
      if (email && !existing.email) existing.email = email;
      if (phone && !existing.phone) existing.phone = phone;
      if (existing.isModified()) await existing.save();
    } else {
      await Subscriber.create({ ...(email && { email }), ...(phone && { phone }) });
    }
  } catch (error) {
    // Two identical requests at the same moment: the second one hits the unique index, which is fine
    if (error?.code !== 11000) throw error;
  }
  res.status(201).json({ success: true, message });
};

const searchFilter = (search) => {
  if (!search) return {};
  const pattern = new RegExp(escapeRegex(search), "i");
  return { $or: [{ email: pattern }, { phone: pattern }] };
};

exports.listSubscribers = async (req, res) => {
  const result = listSubscribersSchema.safeParse(req.query);
  if (!result.success) return sendValidationError(res, result.error);
  const { page, limit, search } = result.data;
  const filter = searchFilter(search);

  const [subscribers, total] = await Promise.all([
    Subscriber.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Subscriber.countDocuments(filter),
  ]);

  res.json({
    success: true,
    subscribers,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
};

exports.deleteSubscriber = async (req, res) => {
  const subscriber = await Subscriber.findByIdAndDelete(req.params.id);
  if (!subscriber) return res.status(404).json({ success: false, message: "Subscriber not found" });
  res.json({ success: true, message: "Subscriber removed" });
};

// A cell that starts with = + - @ would run as a formula when the file is opened in Excel, so it gets a ' in front
const csvCell = (value) => {
  const text = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

exports.exportSubscribers = async (req, res) => {
  const subscribers = await Subscriber.find().sort({ createdAt: -1 }).limit(100000).lean();
  const rows = [
    ["Email", "WhatsApp / Phone", "Source", "Subscribed at"],
    ...subscribers.map((s) => [s.email, s.phone ? `+${s.phone}` : "", s.source, s.createdAt.toISOString()]),
  ];
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="subscribers.csv"');
  res.send(`﻿${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`);
};
