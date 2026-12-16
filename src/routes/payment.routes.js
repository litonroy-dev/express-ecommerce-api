const router = require("express").Router();
const { initPayment, ipn, success, fail, cancel, mockPage } = require("../controllers/payment.controller");
const { isMock } = require("../utils/sslcommerz");
const { protect } = require("../middlewares/auth");
const validateObjectId = require("../middlewares/validateObjectId");

// Public: the payment gateway calls these. They have no login (the gateway has no cookie),
// so every one of them re-checks the payment with the gateway itself.
router.post("/ipn", ipn);
router.post("/success", success);
router.post("/fail", fail);
router.post("/cancel", cancel);

// Development only: the fake gateway page (SSLCOMMERZ_MOCK=true)
if (isMock()) router.get("/mock/:tranId", mockPage);

// Logged-in customer: start (or retry) paying for an order
router.post("/init/:id", protect, validateObjectId, initPayment);

module.exports = router;
