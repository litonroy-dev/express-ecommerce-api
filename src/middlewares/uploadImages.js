const uploadFactory = require("./uploadFactory");
const { MAX_IMAGES_PER_UPLOAD } = require("../config/uploads");

// Product images: form field "images", up to MAX_IMAGES_PER_UPLOAD files
module.exports = uploadFactory({ field: "images", kind: "array", maxFiles: MAX_IMAGES_PER_UPLOAD });
