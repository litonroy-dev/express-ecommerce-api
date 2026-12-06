const router = require("express").Router();
const { getPublished, listPublishedSlugs } = require("../controllers/landing.controller");
const { createLandingOrder } = require("../controllers/order.controller");
const { landingOrderLimiter } = require("../middlewares/rateLimiters");

// All public (no login). Mounted at /api/landing
router.get("/", listPublishedSlugs);
router.get("/:slug", getPublished);
router.post("/:slug/order", landingOrderLimiter, createLandingOrder);

module.exports = router;
