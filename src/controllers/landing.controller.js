const LandingPage = require("../models/LandingPage");
const Product = require("../models/Product");
const { slugify } = require("../utils/slug");
const escapeRegex = require("../utils/escapeRegex");
const sendValidationError = require("../utils/sendValidationError");
const { isVisibleToCustomers } = require("../utils/productVisibility");
const { getDealMap } = require("../utils/flashDeal");
const { getSettings } = require("../utils/settings");
const { getSellable } = require("../utils/variant");
const {
  createLandingSchema,
  updateLandingSchema,
  listLandingSchema,
} = require("../validators/landing.validator");

const PRODUCT_FIELDS = "name slug images unit unitSize variants price originalPrice stock minOrderQty";

// ---------------- Admin ----------------

exports.listAdmin = async (req, res) => {
  const parsed = listLandingSchema.safeParse(req.query);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  const { page, limit, status, search } = parsed.data;

  const filter = {};
  if (status) filter.status = status;
  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ title: pattern }, { slug: pattern }];
  }
  const [pages, total] = await Promise.all([
    LandingPage.find(filter)
      .populate("products", "name slug images")
      .sort({ updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    LandingPage.countDocuments(filter),
  ]);
  res.json({ success: true, pages, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
};

exports.getAdmin = async (req, res) => {
  const landing = await LandingPage.findById(req.params.id).populate("products", "name slug images");
  if (!landing) return res.status(404).json({ success: false, message: "Landing page not found" });
  res.json({ success: true, page: landing });
};

// true when every id is a real product
const allProductsExist = async (ids) => (await Product.countDocuments({ _id: { $in: ids } })) === ids.length;

exports.create = async (req, res) => {
  const parsed = createLandingSchema.safeParse(req.body);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  const data = parsed.data;
  data.slug = slugify(data.slug);

  if (!(await allProductsExist(data.products))) {
    return res.status(400).json({ success: false, message: "One of the products was not found" });
  }
  if (await LandingPage.exists({ slug: data.slug })) {
    return res.status(409).json({ success: false, message: "This URL is already used by another landing page" });
  }
  const landing = await LandingPage.create({
    ...data,
    publishedAt: data.status === "published" ? new Date() : null,
  });
  res.status(201).json({ success: true, page: landing });
};

exports.update = async (req, res) => {
  const parsed = updateLandingSchema.safeParse(req.body);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  const old = await LandingPage.findById(req.params.id);
  if (!old) return res.status(404).json({ success: false, message: "Landing page not found" });

  const data = parsed.data;
  if (data.slug) {
    data.slug = slugify(data.slug);
    if (await LandingPage.exists({ slug: data.slug, _id: { $ne: old._id } })) {
      return res.status(409).json({ success: false, message: "This URL is already used by another landing page" });
    }
  }
  if (data.products && !(await allProductsExist(data.products))) {
    return res.status(400).json({ success: false, message: "One of the products was not found" });
  }

  let publishedAt = old.publishedAt;
  if (data.status === "published" && old.status !== "published") publishedAt = new Date();
  if (data.status === "draft") publishedAt = null;

  const landing = await LandingPage.findByIdAndUpdate(
    req.params.id,
    { ...data, publishedAt },
    { returnDocument: "after", runValidators: true }
  );
  res.json({ success: true, page: landing });
};

exports.remove = async (req, res) => {
  const landing = await LandingPage.findByIdAndDelete(req.params.id);
  if (!landing) return res.status(404).json({ success: false, message: "Landing page not found" });
  res.json({ success: true, message: "Landing page deleted" });
};

// ---------------- Public ----------------

// GET /api/landing/:slug  -> the page content + what can be bought (prices come from the products)
exports.getPublished = async (req, res) => {
  const landing = await LandingPage.findOne({ slug: req.params.slug, status: "published" })
    .populate("products", PRODUCT_FIELDS + " isActive expiryDate")
    .lean();
  // Products that are hidden or expired are left out; with none left the page is not shown
  const sellable = (landing?.products ?? []).filter((p) => p && isVisibleToCustomers(p));
  if (!landing || sellable.length === 0) {
    return res.status(404).json({ success: false, message: "Page not found" });
  }

  const dealMap = await getDealMap(sellable.map((p) => p._id));

  const products = sellable.map((product) => {
    const dealPercent = dealMap.get(String(product._id))?.discountPercent;
    // One entry per thing the customer can pick: each active variant, or the product itself
    const ids = product.variants?.length
      ? product.variants.filter((v) => v.isActive !== false).map((v) => v._id)
      : [null];
    const options = ids
      .map((variantId) => getSellable(product, variantId, dealPercent).sellable)
      .filter(Boolean)
      .map((s) => ({
        variantId: s.variantId,
        label: s.label,
        price: s.price,
        originalPrice: s.originalPrice,
        stock: s.stock,
        minOrderQty: s.minOrderQty,
      }));
    return { _id: product._id, name: product.name, images: product.images, unit: product.unit, options };
  });

  const settings = await getSettings();
  const { products: _ignored, ...rest } = landing;
  void _ignored;
  // .lean() skips schema defaults, so pages saved before a field existed need them added here
  const page = { ...rest, discountTiers: rest.discountTiers ?? [], gallery: rest.gallery ?? [], benefits: rest.benefits ?? [], reviews: rest.reviews ?? [], faqs: rest.faqs ?? [] };

  res.json({
    success: true,
    page,
    products,
    shipping: {
      fee: settings.shipping.fee,
      freeShippingOver: settings.shipping.freeShippingOver,
    },
  });
};

// For the sitemap / link checks: every published landing page slug
exports.listPublishedSlugs = async (req, res) => {
  const pages = await LandingPage.find({ status: "published" }).select("slug updatedAt").lean();
  res.json({ success: true, pages });
};
