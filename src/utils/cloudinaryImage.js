const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");
const cloudinary = require("../config/cloudinary");
const { UPLOAD_ROOT } = require("../config/uploads");

// Every image lives under this root folder in Cloudinary, e.g. shop/products/<hex>.
// We only ever delete images inside it, so a wrong URL can never delete someone else's file.
const ROOT = process.env.CLOUDINARY_FOLDER || "shop";

// Upload one image (a Buffer from multer) to <ROOT>/<folder>. Returns { url, publicId }.
// The random public id means two "photo.jpg" uploads never overwrite each other.
exports.uploadImage = (buffer, folder) =>
  new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        {
          folder: `${ROOT}/${folder}`,
          public_id: crypto.randomBytes(16).toString("hex"),
          resource_type: "image",
          allowed_formats: ["jpg", "png", "webp"],
        },
        (err, result) => (err ? reject(err) : resolve({ url: result.secure_url, publicId: result.public_id }))
      )
      .end(buffer);
  });

// Delete an image by the URL we saved in the database. Never throws:
// a missing file must not break updating/deleting the product, banner...
//  - Cloudinary URL (ours)  -> destroy it on Cloudinary
//  - old local URL (/uploads/<folder>/<file>, from before Cloudinary) -> delete from disk
exports.deleteImageByUrl = async (url) => {
  if (!url || typeof url !== "string") return;

  const cloud = url.match(/^https:\/\/res\.cloudinary\.com\/([^/]+)\/image\/upload\/(?:v\d+\/)?(.+)\.(?:jpg|png|webp)$/);
  if (cloud) {
    const [, cloudName, publicId] = cloud;
    if (cloudName === process.env.CLOUDINARY_CLOUD_NAME && publicId.startsWith(`${ROOT}/`)) {
      await cloudinary.uploader.destroy(publicId, { invalidate: true }).catch((e) => console.error("Cloudinary delete failed:", e.message));
    }
    return;
  }

  const local = url.match(/\/uploads\/(products|categories|banners|blogs)\/([a-f0-9]{32}\.(?:jpg|png|webp))$/);
  if (local) await fs.unlink(path.join(UPLOAD_ROOT, local[1], local[2])).catch(() => {});
};
