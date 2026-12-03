const fs = require("fs/promises");
const path = require("path");
const FlashDeal = require("../models/FlashDeal");
const Product = require("../models/Product");
const { BANNER_DIR } = require("../config/uploads");
const {
  createFlashDealSchema,
  updateFlashDealSchema,
} = require("../validators/flashDeal.validator");
const sendValidationError = require("../utils/sendValidationError");
const { visibleToCustomers } = require("../utils/productVisibility");
const { liveFilter, withDeals } = require("../utils/flashDeal");

const notFound = (res) => res.status(404).json({ success: false, message: "Flash deal not found" });

// Flash deal banners are uploaded with the banner image endpoint, so they live in the
// same folder. Delete the file only if it is one of our own uploads.
const removeOwnImage = async (url) => {
  const filename = url?.split("/uploads/banners/")[1];
  if (filename && /^[a-f0-9]{32}\.(jpg|png|webp)$/.test(filename)) {
    await fs.unlink(path.join(BANNER_DIR, filename)).catch(() => {});
  }
};

// Where is this deal in its life? Shown as a badge in the admin panel.
const statusOf = (deal, now = new Date()) => {
  if (!deal.isActive) return "off";
  if (deal.endsAt <= now) return "ended";
  if (deal.startsAt > now) return "upcoming";
  return "live";
};

// Every deal that is running now, each with its products (deal prices applied).
// Deals that have no sellable product left are left out.
// perDealLimit: how many products to send per deal (the home page only needs a few).
// Also used by the home page controller.
exports.getLiveDeals = async (perDealLimit = 0) => {
  const deals = await FlashDeal.find(liveFilter()).sort({ endsAt: 1 });
  if (deals.length === 0) return [];

  // ONE query for the products of all deals
  const ids = deals.flatMap((d) => d.items.map((i) => i.product));
  const found = await Product.find({
    _id: { $in: ids },
    stock: { $gt: 0 },
    ...visibleToCustomers(),
  }).populate("category", "name slug");
  const byId = new Map((await withDeals(found)).map((p) => [String(p._id), p]));

  return deals
    .map((deal) => {
      const products = deal.items.map((i) => byId.get(i.product.toString())).filter(Boolean);
      return {
        _id: deal._id,
        title: deal.title,
        subtitle: deal.subtitle,
        bannerImage: deal.bannerImage,
        startsAt: deal.startsAt,
        endsAt: deal.endsAt,
        productCount: products.length,
        products: perDealLimit ? products.slice(0, perDealLimit) : products,
      };
    })
    .filter((deal) => deal.productCount > 0);
};

// GET /api/flash-deals   (public: only deals that are live right now)
exports.listLiveDeals = async (req, res) => {
  res.json({ success: true, deals: await exports.getLiveDeals() });
};

// GET /api/admin/flash-deals   (admin: every deal, with a status)
exports.listAllDeals = async (req, res) => {
  const deals = await FlashDeal.find()
    .sort({ startsAt: -1 })
    .populate("items.product", "name images price");

  res.json({
    success: true,
    deals: deals.map((d) => ({ ...d.toJSON(), status: statusOf(d) })),
  });
};

// Checks what the schema can't: end after start, and every product really exists.
// Returns an error message, or null when everything is fine.
const checkDeal = async ({ startsAt, endsAt, items }) => {
  if (endsAt <= startsAt) return "End time must be after the start time";
  if (items) {
    const ids = items.map((i) => i.product);
    if ((await Product.countDocuments({ _id: { $in: ids } })) !== ids.length) {
      return "One or more products were not found";
    }
  }
  return null;
};

// POST /api/admin/flash-deals
exports.createDeal = async (req, res) => {
  const result = createFlashDealSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);

  const message = await checkDeal(result.data);
  if (message) return res.status(400).json({ success: false, message });

  const deal = await FlashDeal.create(result.data);
  res.status(201).json({ success: true, deal });
};

// PATCH /api/admin/flash-deals/:id
exports.updateDeal = async (req, res) => {
  const result = updateFlashDealSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);

  const old = await FlashDeal.findById(req.params.id);
  if (!old) return notFound(res);

  // The dates are checked together, even if only one of them is being changed
  const message = await checkDeal({
    startsAt: result.data.startsAt ?? old.startsAt,
    endsAt: result.data.endsAt ?? old.endsAt,
    items: result.data.items,
  });
  if (message) return res.status(400).json({ success: false, message });

  const deal = await FlashDeal.findByIdAndUpdate(req.params.id, result.data, {
    returnDocument: "after",
    runValidators: true,
  });
  if (!deal) return notFound(res);

  // Banner was replaced: remove the old file
  if (result.data.bannerImage && result.data.bannerImage !== old.bannerImage) {
    await removeOwnImage(old.bannerImage);
  }
  res.json({ success: true, deal });
};

// DELETE /api/admin/flash-deals/:id
exports.deleteDeal = async (req, res) => {
  const deal = await FlashDeal.findByIdAndDelete(req.params.id);
  if (!deal) return notFound(res);

  await removeOwnImage(deal.bannerImage);
  res.json({ success: true, message: "Flash deal deleted" });
};
