// Product variants (e.g. 500 g / 1 kg / 2 kg of the same rice, each with its own price & stock).
// Cart, checkout and order all use getSellable(), so they apply the SAME rules.

// Picks what is really being bought: the chosen variant, or the product itself
// when it has no variants. Returns { sellable } or { error }.
// "sellable" has the same shape either way: price, originalPrice, stock, minOrderQty,
// unit, unitSize, label, variantId, sku. quantityError() works on it directly.
exports.getSellable = (product, variantId) => {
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

// Is this cart/order line the one for (productId, variantId)?
exports.sameLine = (item, productId, variantId) =>
  item.product.equals(productId) &&
  String(item.variant ?? "") === String(variantId ?? "");

// Key for maps: "<productId>:<variantId or empty>"
exports.lineKey = (productId, variantId) => `${productId}:${variantId ?? ""}`;
