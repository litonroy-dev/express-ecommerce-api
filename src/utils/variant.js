// Product variants (e.g. 500 g / 1 kg / 2 kg of the same rice, each with its own price & stock).
// Cart, checkout and order all use getSellable(), so they apply the SAME rules.

const { round2 } = require("./quantity");

// Price after a flash deal discount: 200 with 25% -> 150
exports.dealPrice = (price, percent) => round2(price * (1 - percent / 100));

// Picks what is really being bought: the chosen variant, or the product itself
// when it has no variants. Returns { sellable } or { error }.
// "sellable" has the same shape either way: price, originalPrice, stock, minOrderQty,
// unit, unitSize, label, variantId, sku. quantityError() works on it directly.
const pickSellable = (product, variantId) => {
  if (product.variants?.length > 0) {
    if (!variantId) return { error: "Please select a variant (size)" };
    const variant = product.variants.find((v) => v._id.equals(variantId));
    if (!variant || variant.isActive === false) {
      return { error: "This variant is no longer available" };
    }
    return {
      sellable: {
        variantId: variant._id,
        label: variant.label,
        sku: variant.sku,
        price: variant.price,
        originalPrice: variant.originalPrice ?? null,
        stock: variant.stock,
        minOrderQty: variant.minOrderQty ?? product.minOrderQty,
        unit: product.unit,
        unitSize: variant.unitSize ?? product.unitSize,
      },
    };
  }

  // A product without variants must not be bought "as a variant"
  if (variantId) return { error: "This product has no such variant" };
  return {
    sellable: {
      variantId: null,
      label: null,
      sku: product.sku,
      price: product.price,
      originalPrice: product.originalPrice ?? null,
      stock: product.stock,
      minOrderQty: product.minOrderQty,
      unit: product.unit,
      unitSize: product.unitSize,
    },
  };
};

// dealPercent (optional): the product is in a live flash deal, so the price is reduced and
// the normal price becomes the crossed-out "originalPrice".
exports.getSellable = (product, variantId, dealPercent = 0) => {
  const picked = pickSellable(product, variantId);
  if (!picked.sellable || !dealPercent) return picked;
  const { sellable } = picked;
  return {
    sellable: {
      ...sellable,
      originalPrice: sellable.price,
      price: exports.dealPrice(sellable.price, dealPercent),
    },
  };
};

// Is this cart/order line the one for (productId, variantId)?
exports.sameLine = (item, productId, variantId) =>
  item.product.equals(productId) &&
  String(item.variant ?? "") === String(variantId ?? "");

// Key for maps: "<productId>:<variantId or empty>"
exports.lineKey = (productId, variantId) => `${productId}:${variantId ?? ""}`;
