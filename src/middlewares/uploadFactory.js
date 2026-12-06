const multer = require("multer");
const { MAX_IMAGE_SIZE } = require("../config/uploads");

const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

// Builds an upload middleware. Files are kept IN MEMORY (req.file.buffer / req.files[i].buffer),
// nothing touches the disk; the controller then sends the buffer to Cloudinary.
// kind: "single" (one file) or "array" (many). field: the form field name.
module.exports = ({ field, kind = "single", maxFiles = 1 }) => {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_IMAGE_SIZE, files: maxFiles },
    fileFilter: (req, file, cb) => {
      if (ALLOWED.includes(file.mimetype)) return cb(null, true);
      cb(Object.assign(new Error("Only JPG, PNG and WebP images are allowed"), { code: "INVALID_FILE_TYPE" }));
    },
  });
  const handler = kind === "array" ? upload.array(field, maxFiles) : upload.single(field);

  return (req, res, next) =>
    handler(req, res, (err) => {
      if (!err) return next();
      const messages = {
        LIMIT_FILE_SIZE: `Each image must be ${MAX_IMAGE_SIZE / 1024 / 1024}MB or smaller`,
        LIMIT_FILE_COUNT: `You can upload at most ${maxFiles} image(s) at once`,
        LIMIT_UNEXPECTED_FILE: `Send at most ${maxFiles} file(s), in a field named "${field}"`,
        INVALID_FILE_TYPE: err.message,
      };
      if (messages[err.code]) return res.status(400).json({ success: false, message: messages[err.code] });
      next(err);
    });
};
