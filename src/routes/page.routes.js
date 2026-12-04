const router = require("express").Router();
const { getPublishedPage, listPublishedPages } = require("../controllers/page.controller");

router.get("/", listPublishedPages);
router.get("/:slug", getPublishedPage);

module.exports = router;
