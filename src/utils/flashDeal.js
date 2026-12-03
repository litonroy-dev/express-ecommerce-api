// Flash deals: time-limited discounts on products.
// The cart, checkout and product pages all use these helpers, so they show and charge
// the SAME price.
const FlashDeal = require("../models/FlashDeal");
const { dealPrice } = require("./variant");

// MongoDB filter for deals that are running right now
exports.liveFilter = () => {
  const now = new Date();
  return { isActive: true, startsAt: { $lte: now }, endsAt: { $gt: now } };
};

// Map of productId -> { discountPercent, endsAt } for the products that are in a live deal.
// If a product is in two live deals, the bigger discount wins.
exports.getDealMap = async (productIds) => {
  const map = new Map();
  if (productIds.length === 0) return map;

  const wanted = new Set(productIds.map(String));
  const deals = await FlashDeal.find({
    ...exports.liveFilter(),
    "items.product": { $in: productIds },
  });

  for (const deal of deals) {
    for (const item of deal.items) {
      const id = item.product.toString();
      if (!wanted.has(id)) continue;
      const current = map.get(id);
      if (!current || item.discountPercent > current.discountPercent) {
        map.set(id, { discountPercent: item.discountPercent, endsAt: deal.endsAt });
      }
    }
  }
  return map;
};

// Product JSON with the deal price applied: price drops, the old price is crossed out,
// and "flashDeal" tells the frontend when the deal ends.
const applyDeal = (json, deal) => {
  const pct = deal.discountPercent;
  return {
    ...json,
    originalPrice: json.price,
    price: dealPrice(json.price, pct),
    discountPercent: pct,
    variants: json.variants.map((v) => ({
      ...v,
      originalPrice: v.price,
      price: dealPrice(v.price, pct),
    })),
    flashDeal: { discountPercent: pct, endsAt: deal.endsAt },
  };
};

// Takes Product documents, returns plain JSON objects (deal prices applied where needed)
exports.withDeals = async (products) => {
  const map = await exports.getDealMap(products.map((p) => p._id));
  return products.map((p) => {
    const json = p.toJSON();
    const deal = map.get(p._id.toString());
    return deal ? applyDeal(json, deal) : json;
  });
};
