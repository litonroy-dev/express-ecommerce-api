const router = require("express").Router();
const { listLiveDeals } = require("../controllers/flashDeal.controller");

// Public: no login needed. (The admin routes are in admin.routes.js)
router.get("/", listLiveDeals);

module.exports = router;
