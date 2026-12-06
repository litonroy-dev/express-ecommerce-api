const { getSettings } = require("../utils/settings");

// Blocks a route while the shop's own delivery team is switched off
// (Settings > Shipping > "Use my own delivery team"). Use it AFTER protect.
exports.requireDeliveryEnabled = async (req, res, next) => {
  const settings = await getSettings();
  if (settings.delivery?.panelEnabled !== true) {
    return res.status(403).json({ success: false, message: "Delivery team is turned off" });
  }
  next();
};
