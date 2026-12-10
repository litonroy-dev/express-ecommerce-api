const mongoose = require("mongoose");
const { PAYMENT_METHODS, SHIPPING_FEE, FREE_SHIPPING_OVER } = require("../constants/order");

// The shop's settings. There is only ONE document (a "singleton"), edited by the admin.
// Every field has a default, so the shop works before the admin saves anything.
const settingsSchema = new mongoose.Schema(
  {
    // Fixed key + unique index = it is impossible to create a second settings document
    key: { type: String, default: "main", unique: true },

    // ---- Store info ----
    storeName: { type: String, default: "My Shop", trim: true },
    tagline: { type: String, default: "", trim: true },
    logo: { type: String, default: "" }, // image URL
    favicon: { type: String, default: "" },
    shareImage: { type: String, default: "" }, // default picture when a page is shared (Facebook, WhatsApp...)

    // ---- Contact (footer / contact page) ----
    contact: {
      email: { type: String, default: "", trim: true },
      phone: { type: String, default: "", trim: true },
      whatsapp: { type: String, default: "", trim: true },
      address: { type: String, default: "", trim: true },
      openingHours: { type: String, default: "", trim: true }, // "Sat-Thu 9am-9pm"
    },

    social: {
      facebook: { type: String, default: "" },
      instagram: { type: String, default: "" },
      youtube: { type: String, default: "" },
      twitter: { type: String, default: "" },
    },

    // ---- Currency (display only; prices are stored as plain numbers) ----
    currency: {
      code: { type: String, default: "BDT", uppercase: true, trim: true },
      symbol: { type: String, default: "৳", trim: true },
      position: { type: String, enum: ["before", "after"], default: "before" },
    },

    // ---- Delivery ----
    shipping: {
      fee: { type: Number, default: SHIPPING_FEE, min: 0 },
      // Free delivery when (subtotal - discount) reaches this. 0 = never free.
      freeShippingOver: { type: Number, default: FREE_SHIPPING_OVER, min: 0 },
      estimatedDelivery: { type: String, default: "", trim: true }, // "1-2 days inside Dhaka"
    },

    // ---- Own delivery team ----
    // Off = the admin panel hides delivery men, assigning and cash collection
    // (for shops that hand parcels to a courier instead). Orders work the same.
    delivery: {
      panelEnabled: { type: Boolean, default: false },
    },

    // ---- Tax / VAT ----
    tax: {
      enabled: { type: Boolean, default: false },
      label: { type: String, default: "VAT", trim: true },
      ratePercent: { type: Number, default: 0, min: 0, max: 100 },
      // true  = prices already include the tax (it is only shown, not added)
      // false = tax is added on top at checkout
      inclusive: { type: Boolean, default: true },
    },

    // ---- Orders & payment ----
    order: {
      minOrderAmount: { type: Number, default: 0, min: 0 }, // subtotal needed to checkout
      paymentMethods: { type: [{ type: String, enum: PAYMENT_METHODS }], default: PAYMENT_METHODS },
    },

    // ---- Maintenance: while on, customers can browse but cannot place orders ----
    maintenance: {
      enabled: { type: Boolean, default: false },
      message: { type: String, default: "We are updating the shop. Please try again later." },
    },

    // ---- SEO ----
    seo: {
      metaTitle: { type: String, default: "" },
      metaDescription: { type: String, default: "" },
      homeContent: { type: String, default: "" },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Settings", settingsSchema);
