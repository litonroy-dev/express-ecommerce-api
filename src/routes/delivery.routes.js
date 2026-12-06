const router = require("express").Router();
const {
  getSummary,
  listMyDeliveries,
  getMyDelivery,
  updateMyDeliveryStatus,
  getMyCash,
} = require("../controllers/delivery.controller");
const { protect, restrictTo } = require("../middlewares/auth");
const { requireDeliveryEnabled } = require("../middlewares/deliveryEnabled");
const validateObjectId = require("../middlewares/validateObjectId");

// One line protects EVERY route below: logged in, role "delivery", and the delivery team switched on.
router.use(protect, restrictTo("delivery"), requireDeliveryEnabled);

router.get("/summary", getSummary);
router.get("/cash", getMyCash);
router.get("/orders", listMyDeliveries);
router.get("/orders/:id", validateObjectId, getMyDelivery);
router.patch("/orders/:id/status", validateObjectId, updateMyDeliveryStatus);

module.exports = router;
