const Coupon = require("../models/Coupon");
const Order = require("../models/Order");
const { round2 } = require("./quantity");

// The part of the cart the coupon applies to.
// No product list on the coupon = the whole cart. Otherwise only the listed products count.
// "items" are cart/order lines: { product, lineTotal }.
exports.getEligibleSubtotal = (coupon, items) => {
  const allowed = new Set((coupon?.products ?? []).map((id) => id.toString()));
  const eligible = allowed.size === 0 ? items : items.filter((i) => allowed.has(i.product.toString()));
  return round2(eligible.reduce((sum, i) => sum + i.lineTotal, 0));
};

// Returns a message explaining why the coupon can't be used, or null if it CAN be used.
// "coupon" may be null (code not found), so that case is handled here too.
// "subtotal" is the ELIGIBLE subtotal (see getEligibleSubtotal).
exports.getCouponError = async (coupon, subtotal, userId) => {
  const now = new Date();

  // Same message for "doesn't exist" and "switched off", so people can't
  // find out which codes exist by trying many of them.
  if (!coupon || !coupon.isActive) return "Invalid coupon code";

  if (coupon.startsAt && coupon.startsAt > now) return "This coupon is not active yet";
  if (coupon.expiresAt && coupon.expiresAt < now) return "This coupon has expired";

  if (coupon.usageLimit != null && coupon.usageCount >= coupon.usageLimit) {
    return "This coupon has reached its usage limit";
  }

  // Coupon is limited to some products and none of them are in the cart
  if (coupon.products?.length > 0 && subtotal <= 0) {
    return "This coupon does not apply to the items in your cart";
  }

  if (subtotal < coupon.minOrderAmount) {
    return `Minimum order amount for this coupon is ${coupon.minOrderAmount}`;
  }

  // How many times has THIS customer already used it? (cancelled orders don't count)
  const timesUsed = await Order.countDocuments({
    user: userId,
    couponCode: coupon.code,
    status: { $ne: "cancelled" },
  });
  if (timesUsed >= coupon.perUserLimit) return "You have already used this coupon";

  return null;
};

// How much money the coupon takes off the subtotal
exports.calculateDiscount = (coupon, subtotal) => {
  let discount =
    coupon.type === "percentage" ? (subtotal * coupon.value) / 100 : coupon.value;

  // Cap for percentage coupons (20% off, but at most 200)
  if (coupon.type === "percentage" && coupon.maxDiscount != null) {
    discount = Math.min(discount, coupon.maxDiscount);
  }

  // The discount can never be more than the items cost (total must not go negative)
  return round2(Math.min(discount, subtotal));
};

// ONE place that does the money math, used by both the coupon preview and checkout,
// so the customer always sees the same total in both.
// Free shipping is checked AFTER the discount.
// "settings" = the shop settings (shipping fee, free-shipping limit, tax) set by the admin.
// Tax: "inclusive" prices already contain it (we only report the amount);
// otherwise it is added on top of the discounted subtotal.
exports.calculateTotals = (subtotal, discount, settings) => {
  const { shipping, tax: taxSettings } = settings;
  const afterDiscount = round2(subtotal - discount);

  const freeShipping = shipping.freeShippingOver > 0 && afterDiscount >= shipping.freeShippingOver;
  const shippingFee = freeShipping ? 0 : shipping.fee;

  let tax = 0;
  if (taxSettings.enabled && taxSettings.ratePercent > 0) {
    tax = taxSettings.inclusive
      ? round2(afterDiscount - afterDiscount / (1 + taxSettings.ratePercent / 100))
      : round2((afterDiscount * taxSettings.ratePercent) / 100);
  }
  const addedTax = taxSettings.enabled && !taxSettings.inclusive ? tax : 0;

  return {
    subtotal,
    discount,
    tax,
    taxInclusive: taxSettings.inclusive,
    shippingFee,
    total: round2(afterDiscount + addedTax + shippingFee),
  };
};

// Gives one use back (when an order is cancelled or checkout fails halfway)
exports.releaseCoupon = async (code) => {
  if (!code) return;
  await Coupon.updateOne({ code, usageCount: { $gt: 0 } }, { $inc: { usageCount: -1 } });
};
