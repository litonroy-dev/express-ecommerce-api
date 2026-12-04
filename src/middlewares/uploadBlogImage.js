const multer = require("multer");
const crypto = require("crypto");
const { BLOG_DIR, MAX_IMAGE_SIZE } = require("../config/uploads");

const extensions = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
const upload = multer({
  storage: multer.diskStorage({ destination: BLOG_DIR, filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString("hex") + extensions[file.mimetype]) }),
  limits: { fileSize: MAX_IMAGE_SIZE, files: 1 },
  fileFilter: (req, file, cb) => extensions[file.mimetype] ? cb(null, true) : cb(Object.assign(new Error("Only JPG, PNG and WebP images are allowed"), { code: "INVALID_FILE_TYPE" })),
});

module.exports = (req, res, next) => upload.single("image")(req, res, (err) => {
  if (!err) return next();
  const message = { LIMIT_FILE_SIZE: `Image must be ${MAX_IMAGE_SIZE / 1024 / 1024}MB or smaller`, LIMIT_UNEXPECTED_FILE: 'Send the file in a field named "image"', INVALID_FILE_TYPE: err.message }[err.code];
  if (message) return res.status(400).json({ success: false, message });
  next(err);
});
