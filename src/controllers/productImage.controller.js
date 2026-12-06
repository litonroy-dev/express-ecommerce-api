const Product = require("../models/Product");
const { MAX_IMAGES_PER_PRODUCT } = require("../config/uploads");
const { hasImageSignatureBuffer } = require("../utils/imageFile");
const { uploadImage, deleteImageByUrl } = require("../utils/cloudinaryImage");

// POST /api/products/:id/images   (admin only)
// Send as multipart/form-data, field name "images", up to 5 files.
// multer keeps the files in memory (req.files[i].buffer); nothing is saved yet,
// so the checks below can simply return. Only valid files are sent to Cloudinary.
exports.uploadImages = async (req, res) => {
  const files = req.files ?? [];

  if (files.length === 0) {
    return res
      .status(400)
      .json({ success: false, message: 'No images received. Use the form field "images"' });
  }

  const product = await Product.findById(req.params.id);
  if (!product) {
    return res.status(404).json({ success: false, message: "Product not found" });
  }

  // Make sure the files really are images (the browser's MIME type can be faked)
  if (!files.every((file) => hasImageSignatureBuffer(file.buffer))) {
    return res
      .status(400)
      .json({ success: false, message: "One or more files are not valid images" });
  }

  if (product.images.length + files.length > MAX_IMAGES_PER_PRODUCT) {
    return res.status(400).json({
      success: false,
      message: `A product can have at most ${MAX_IMAGES_PER_PRODUCT} images (it has ${product.images.length})`,
    });
  }

  // Upload to Cloudinary, then save the https URLs on the product
  const uploaded = await Promise.all(files.map((file) => uploadImage(file.buffer, "products")));
  product.images.push(...uploaded.map((image) => image.url));
  await product.save();

  res.status(201).json({ success: true, product });
};

// DELETE /api/products/:id/images/:filename   (admin only)
// :filename is the last part of the image URL, e.g. 9f2c...e1.jpg
exports.deleteImage = async (req, res) => {
  const { filename } = req.params;

  // Only accept names that look exactly like the ones WE generate (32 hex characters + extension)
  if (!/^[a-f0-9]{32}\.(jpg|png|webp)$/.test(filename)) {
    return res.status(400).json({ success: false, message: "Invalid filename" });
  }

  const product = await Product.findById(req.params.id);
  if (!product) {
    return res.status(404).json({ success: false, message: "Product not found" });
  }

  const url = product.images.find((u) => u.endsWith(`/${filename}`));
  if (!url) {
    return res.status(404).json({ success: false, message: "Image not found on this product" });
  }

  product.images = product.images.filter((u) => u !== url);
  await product.save();

  await deleteImageByUrl(url);

  res.json({ success: true, product });
};
