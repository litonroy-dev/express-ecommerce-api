const Cart = require("../models/Cart");
const Product = require("../models/Product");
const {
  addToCartSchema,
  updateCartItemSchema,
  mergeCartSchema,
  removeCartItemQuerySchema,
} = require("../validators/cart.validator");
const sendValidationError = require("../utils/sendValidationError");
const { visibleToCustomers, isVisibleToCustomers } = require("../utils/productVisibility");
const { round2, round3, quantityError } = require("../utils/quantity");
const { getSellable, sameLine, lineKey } = require("../utils/variant");
const { getDealMap } = require("../utils/flashDeal");

// Find the user's cart, or create an empty one. "upsert" does it in ONE atomic step,
// so two requests at the same time can't create two carts.
const getOrCreateCart = (userId) =>
  Cart.findOneAndUpdate(
    { user: userId },
    { $setOnInsert: { user: userId } }, // only applied when a new cart is created
    { upsert: true, returnDocument: "after" }
  );

// Turns the cart into the response the frontend needs:
// product details + line totals + subtotal. Prices come from the CURRENT product data.
const sendCart = async (res, cart) => {
  // Load all products of the cart with ONE query (not one query per item)
  const products = await Product.find({ _id: { $in: cart.items.map((i) => i.product) } });
  const productById = new Map(products.map((p) => [p._id.toString(), p]));
  const dealMap = await getDealMap(products.map((p) => p._id)); // live flash deal prices

  let subtotal = 0;

  const items = cart.items.map((item) => {
    const product = productById.get(item.product.toString());

    // The product may have been hidden, expired, or removed after it was added
    const available = Boolean(product) && isVisibleToCustomers(product);
    if (!available) {
      return {
        productId: item.product,
        variantId: item.variant ?? null,
        quantity: item.quantity,
        available: false,
        issue: "This product is no longer available",
      };
    }

    // Price, stock... come from the chosen variant (or from the product itself)
    const { sellable, error } = getSellable(
      product,
      item.variant,
      dealMap.get(product._id.toString())?.discountPercent
    );
    if (error) {
      return {
        productId: item.product,
        variantId: item.variant ?? null,
        quantity: item.quantity,
        available: false,
        issue: error,
      };
    }

    const lineTotal = round2(sellable.price * item.quantity);
    subtotal += lineTotal;

    return {
      productId: product._id,
      variantId: sellable.variantId,
      variantLabel: sellable.label,
      name: product.name,
      slug: product.slug,
      image: product.images[0] ?? null,
      unit: product.unit,
      unitSize: sellable.unitSize,
      price: sellable.price,
      originalPrice: sellable.originalPrice,
      quantity: item.quantity,
      stock: sellable.stock,
      minOrderQty: sellable.minOrderQty,
      lineTotal,
      available: true,
      // Stock may have dropped since the item was added. Frontend can show this warning.
      issue: quantityError(sellable, item.quantity),
    };
  });

  res.json({
    success: true,
    cart: { items, totalItems: items.length, subtotal: round2(subtotal) },
  });
};

// GET /api/cart
exports.getCart = async (req, res) => {
  // No need to save an empty cart just because someone looked at it
  const cart = (await Cart.findOne({ user: req.user._id })) ?? new Cart({ user: req.user._id });
  await sendCart(res, cart);
};

// POST /api/cart/items   body: { productId, variantId?, quantity }
// variantId is required when the product has variants (500 g / 1 kg ...).
// If the same product + variant is already in the cart, the quantity is ADDED to it.
exports.addItem = async (req, res) => {
  const result = addToCartSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);

  const { productId, variantId, quantity } = result.data;

  // Only products customers can see may be added
  const product = await Product.findOne({ _id: productId, ...visibleToCustomers() });
  if (!product) {
    return res.status(404).json({ success: false, message: "Product not found" });
  }

  // The selected variant decides the price and the stock
  const { sellable, error: variantError } = getSellable(product, variantId);
  if (variantError) return res.status(400).json({ success: false, message: variantError });

  const cart = await getOrCreateCart(req.user._id);
  const existing = cart.items.find((item) => sameLine(item, product._id, sellable.variantId));

  const newQuantity = round3((existing?.quantity ?? 0) + quantity);

  const error = quantityError(sellable, newQuantity);
  if (error) return res.status(400).json({ success: false, message: error });

  if (existing) {
    existing.quantity = newQuantity;
  } else {
    cart.items.push({ product: product._id, variant: sellable.variantId, quantity: newQuantity });
  }
  await cart.save();

  await sendCart(res, cart);
};

// PATCH /api/cart/items/:id   body: { quantity, variantId? }   (:id is the product id)
// Sets the quantity to the new value (it does NOT add).
exports.updateItem = async (req, res) => {
  const result = updateCartItemSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);

  const cart = await getOrCreateCart(req.user._id);
  const item = cart.items.find((i) => sameLine(i, req.params.id, result.data.variantId));
  if (!item) {
    return res.status(404).json({ success: false, message: "Item is not in your cart" });
  }

  const product = await Product.findOne({ _id: req.params.id, ...visibleToCustomers() });
  if (!product) {
    return res
      .status(404)
      .json({ success: false, message: "This product is no longer available" });
  }

  const { sellable, error: variantError } = getSellable(product, item.variant);
  if (variantError) return res.status(404).json({ success: false, message: variantError });

  const quantity = round3(result.data.quantity);
  const error = quantityError(sellable, quantity);
  if (error) return res.status(400).json({ success: false, message: error });

  item.quantity = quantity;
  await cart.save();

  await sendCart(res, cart);
};

// DELETE /api/cart/items/:id?variantId=...   (:id is the product id)
exports.removeItem = async (req, res) => {
  const result = removeCartItemQuerySchema.safeParse(req.query);
  if (!result.success) return sendValidationError(res, result.error);

  const cart = await getOrCreateCart(req.user._id);

  const before = cart.items.length;
  cart.items = cart.items.filter((i) => !sameLine(i, req.params.id, result.data.variantId));

  if (cart.items.length === before) {
    return res.status(404).json({ success: false, message: "Item is not in your cart" });
  }
  await cart.save();

  await sendCart(res, cart);
};

// DELETE /api/cart   (empty the whole cart)
exports.clearCart = async (req, res) => {
  const cart = await getOrCreateCart(req.user._id);
  cart.items = [];
  await cart.save();

  await sendCart(res, cart);
};

// POST /api/cart/merge   body: { items: [{ productId, variantId?, quantity }] }
// Called right after login: the browser's guest cart is merged into the saved cart.
// Rules: for a product(+variant) in both carts the BIGGER quantity wins (not the sum), so a
// repeated call (page reload, double request) never inflates the cart. Quantities are clamped
// to the stock instead of failing, and products that are unavailable or sold out are skipped.
exports.mergeCart = async (req, res) => {
  const result = mergeCartSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);

  // The same product + variant may appear twice in the guest cart: keep the biggest quantity
  const wanted = new Map();
  for (const { productId, variantId, quantity } of result.data.items) {
    const key = lineKey(productId, variantId);
    wanted.set(key, {
      productId,
      variantId,
      quantity: Math.max(wanted.get(key)?.quantity ?? 0, quantity),
    });
  }

  const productIds = [...new Set([...wanted.values()].map((w) => w.productId))];
  const products = await Product.find({ _id: { $in: productIds }, ...visibleToCustomers() });
  const productById = new Map(products.map((p) => [p._id.toString(), p]));
  const cart = await getOrCreateCart(req.user._id);

  for (const { productId, variantId, quantity: guestQuantity } of wanted.values()) {
    const product = productById.get(productId);
    if (!product) continue;

    const { sellable } = getSellable(product, variantId);
    if (!sellable || sellable.stock <= 0) continue;

    const existing = cart.items.find((i) => sameLine(i, product._id, sellable.variantId));

    let quantity = Math.max(guestQuantity, existing?.quantity ?? 0);
    quantity = round3(Math.min(Math.max(quantity, sellable.minOrderQty), sellable.stock));
    if (quantityError(sellable, quantity)) continue;

    if (existing) existing.quantity = quantity;
    else cart.items.push({ product: product._id, variant: sellable.variantId, quantity });
  }
  await cart.save();

  await sendCart(res, cart);
};
