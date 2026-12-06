// Images are stored on Cloudinary (see utils/cloudinaryImage.js).
// UPLOAD_ROOT is only used to serve / delete OLD images that were saved on disk before.
exports.UPLOAD_ROOT = require("path").join(__dirname, "../../uploads");

// Limits, in one place
exports.MAX_IMAGE_SIZE = 2 * 1024 * 1024; // 2 MB per image
exports.MAX_IMAGES_PER_UPLOAD = 5; // files in ONE request
exports.MAX_IMAGES_PER_PRODUCT = 8; // total images on one product
