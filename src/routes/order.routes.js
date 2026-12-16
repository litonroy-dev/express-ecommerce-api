const router = require("express").Router();
const {
  trackOrder,
  createOrder,
  previewOrder,
  listMyOrders,
  listAllOrders,
  getOrder,
  cancelOrder,
  updateOrderStatus,
  assignDeliveryMan,
  markRefunded,
} = require("../controllers/order.controller");
const { protect, restrictTo } = require("../middlewares/auth");
const validateObjectId = require("../middlewares/validateObjectId");
const { trackOrderLimiter } = require("../middlewares/rateLimiters");

// Public: track an order with its number + email (must be BEFORE protect)
router.post("/track", trackOrderLimiter, trackOrder);

// Every other order route needs a logged-in user
router.use(protect);

// Customer
router.post("/preview", previewOrder);
router.post("/", createOrder);
router.get("/", listMyOrders);

// Admin. IMPORTANT: "/all" must be BEFORE "/:id", otherwise Express would
// treat the word "all" as an order id.
router.get("/all", restrictTo("admin"), listAllOrders);

router.get("/:id", validateObjectId, getOrder);
router.patch("/:id/cancel", validateObjectId, cancelOrder);
router.patch("/:id/status", restrictTo("admin"), validateObjectId, updateOrderStatus);
router.patch("/:id/assign", restrictTo("admin"), validateObjectId, assignDeliveryMan);
router.patch("/:id/refund", restrictTo("admin"), validateObjectId, markRefunded);

module.exports = router;
