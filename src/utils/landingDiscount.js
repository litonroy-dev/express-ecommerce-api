const { round2 } = require("./quantity");

// Combo discount of a landing page. The admin sets "tiers": buy N or more items, get a % or
// a fixed amount off. The customer gets the BEST tier he reaches (tiers are never added up).
// The same rule is used by the server (the real price) and by the page (the live preview).

// The best tier for this many items, or null. "Best" = the biggest discount in money.
exports.bestTier = (tiers, itemCount, subtotal) => {
  let best = null;
  let bestAmount = 0;
  for (const tier of tiers ?? []) {
    if (itemCount < tier.minQty) continue;
    const amount = exports.tierAmount(tier, subtotal);
    if (amount > bestAmount) {
      best = tier;
      bestAmount = amount;
    }
  }
  return best;
};

// Money a tier takes off. Never more than the subtotal itself.
exports.tierAmount = (tier, subtotal) => {
  const raw = tier.type === "percent" ? (subtotal * tier.value) / 100 : tier.value;
  return round2(Math.min(Math.max(raw, 0), subtotal));
};

// Text saved on the order so the admin can see WHY there is a discount
exports.tierLabel = (tier) =>
  `Combo ${tier.minQty}+ items: ${tier.type === "percent" ? `${tier.value}%` : tier.value} off`;
