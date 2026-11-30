const Settings = require("../models/Settings");
const { updateSettingsSchema } = require("../validators/settings.validator");
const sendValidationError = require("../utils/sendValidationError");
const { getSettings, clearSettingsCache, toPublicSettings } = require("../utils/settings");

// GET /api/settings   (public)
// Store name, logo, contact, currency, shipping/tax rules... for the whole frontend.
exports.getPublicSettings = async (req, res) => {
  res.json({ success: true, settings: toPublicSettings(await getSettings()) });
};

// GET /api/admin/settings   (admin: every field)
exports.getAdminSettings = async (req, res) => {
  res.json({ success: true, settings: await getSettings() });
};

// PATCH /api/admin/settings   (admin)
exports.updateSettings = async (req, res) => {
  const result = updateSettingsSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);

  await getSettings(); // make sure the document exists
  const settings = await Settings.findOne({ key: "main" });

  // set() with a nested object would REPLACE the group; "group.field" changes one field only.
  for (const [key, value] of Object.entries(result.data)) {
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      for (const [field, fieldValue] of Object.entries(value)) {
        settings.set(`${key}.${field}`, fieldValue);
      }
    } else {
      settings.set(key, value);
    }
  }
  await settings.save();
  clearSettingsCache();

  res.json({ success: true, settings: settings.toObject() });
};
