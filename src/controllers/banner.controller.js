const Banner = require("../models/Banner");
const { hasImageSignatureBuffer } = require("../utils/imageFile");
const { uploadImage, deleteImageByUrl } = require("../utils/cloudinaryImage");
const { createBannerSchema, updateBannerSchema } = require("../validators/banner.validator");
const sendValidationError = require("../utils/sendValidationError");

const removeOwnImage = deleteImageByUrl;

const notFound = (res) => res.status(404).json({ success: false, message: "Banner not found" });

// GET /api/banners   (public: only active banners, in display order)
exports.listActiveBanners = async (req, res) => {
  const allBanners = await Banner.find({ isActive: true }).sort({ sortOrder: 1, createdAt: -1 });
  res.json({
    success: true,
    banners: allBanners.filter((banner) => banner.placement !== "medium"),
    mediumBanners: allBanners.filter((banner) => banner.placement === "medium"),
  });
};

// GET /api/admin/banners   (admin: all banners, including hidden)
exports.listAllBanners = async (req, res) => {
  const banners = await Banner.find().sort({ sortOrder: 1, createdAt: -1 });
  res.json({ success: true, banners });
};

// POST /api/admin/banners/image
// multipart/form-data with field "image" (JPG/PNG/WebP, max 2 MB). Returns the public URL;
// the admin then sends that URL when creating/updating the banner.
exports.uploadBannerImage = async (req, res) => {
  const file = req.file;
  if (!file) {
    return res.status(400).json({ success: false, message: 'No image received. Use the form field "image"' });
  }
  if (!hasImageSignatureBuffer(file.buffer)) {
    return res.status(400).json({ success: false, message: "File is not a valid image" });
  }
  const { url } = await uploadImage(file.buffer, "banners");
  res.status(201).json({ success: true, url });
};

// POST /api/admin/banners
exports.createBanner = async (req, res) => {
  const result = createBannerSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);

  const banner = await Banner.create(result.data);
  res.status(201).json({ success: true, banner });
};

// PATCH /api/admin/banners/:id
exports.updateBanner = async (req, res) => {
  const result = updateBannerSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);

  const old = await Banner.findById(req.params.id);
  if (!old) return notFound(res);

  const banner = await Banner.findByIdAndUpdate(req.params.id, result.data, {
    returnDocument: "after",
    runValidators: true,
  });
  if (!banner) return notFound(res);

  // Image was replaced: remove the old file
  if (result.data.image && result.data.image !== old.image) await removeOwnImage(old.image);

  res.json({ success: true, banner });
};

// DELETE /api/admin/banners/:id
exports.deleteBanner = async (req, res) => {
  const banner = await Banner.findByIdAndDelete(req.params.id);
  if (!banner) return notFound(res);

  await removeOwnImage(banner.image);
  res.json({ success: true, message: "Banner deleted" });
};
