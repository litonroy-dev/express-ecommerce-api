const router = require("express").Router();
const { listPublished, getPublished } = require("../controllers/blog.controller");
router.get("/", listPublished);
router.get("/:slug", getPublished);
module.exports = router;
