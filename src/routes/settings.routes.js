const router = require("express").Router();
const { getPublicSettings } = require("../controllers/settings.controller");

// GET /api/settings  (public)
router.get("/", getPublicSettings);

module.exports = router;
