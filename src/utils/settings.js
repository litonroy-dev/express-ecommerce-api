const Settings = require("../models/Settings");

// Settings are read on almost every checkout/coupon request but change rarely,
// so keep them in memory for a short time. updateSettings() clears this cache.
const CACHE_MS = 30 * 1000;
let cached = null;
let cachedAt = 0;

// Returns the settings as a plain object. Creates the document (with all defaults)
// the first time. "upsert" is atomic, so two requests can't create two documents.
exports.getSettings = async () => {
  if (cached && Date.now() - cachedAt < CACHE_MS) return cached;

  const doc = await Settings.findOneAndUpdate(
    { key: "main" },
    { $setOnInsert: { key: "main" } },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
  );
  cached = doc.toObject();
  cachedAt = Date.now();
  return cached;
};

exports.clearSettingsCache = () => {
  cached = null;
};

// Only what visitors may see. Never send the whole document to the public.
exports.toPublicSettings = (s) => ({
  storeName: s.storeName,
  tagline: s.tagline,
  logo: s.logo,
  favicon: s.favicon,
  shareImage: s.shareImage,
  contact: s.contact,
  social: s.social,
  currency: s.currency,
  shipping: s.shipping,
  tax: s.tax,
  delivery: { panelEnabled: s.delivery?.panelEnabled === true },
  minOrderAmount: s.order.minOrderAmount,
  paymentMethods: s.order.paymentMethods,
  maintenance: s.maintenance,
  seo: s.seo,
});
