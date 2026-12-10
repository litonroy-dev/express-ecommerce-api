const router = require("express").Router();
const {
  getDashboard,
  listProducts,
  listUsers,
  getUser,
  updateUser,
  deleteUser,
  getProduct,
  getOrder,
  deleteOrder,
  listDeliveryMen,
  createDeliveryMan,
  updateDeliveryMan,
} = require("../controllers/admin.controller");
const {
  listCoupons,
  createCoupon,
  updateCoupon,
  deleteCoupon,
} = require("../controllers/coupon.controller");
const {
  listAllBanners,
  createBanner,
  updateBanner,
  deleteBanner,
  uploadBannerImage,
} = require("../controllers/banner.controller");
const {
  listAllDeals,
  createDeal,
  updateDeal,
  deleteDeal,
} = require("../controllers/flashDeal.controller");
const { getAdminSettings, updateSettings } = require("../controllers/settings.controller");
const { listAdminReviews, setReviewFeatured } = require("../controllers/adminReview.controller");
const { listContactRequests } = require("../controllers/contact.controller");
const { listSubscribers, deleteSubscriber, exportSubscribers } = require("../controllers/subscriber.controller");
const { listAdminPages, createPage, updatePage, deletePage } = require("../controllers/page.controller");
const {
  listManualReviews,
  createManualReview,
  updateManualReview,
  deleteManualReview,
} = require("../controllers/manualReview.controller");
const { listAdmin: listBlogs, create: createBlog, update: updateBlog, remove: deleteBlog, uploadCover } = require("../controllers/blog.controller");
const uploadBlogImage = require("../middlewares/uploadBlogImage");
const uploadBannerImageMiddleware = require("../middlewares/uploadBannerImage");
const landing = require("../controllers/landing.controller");
const { listCash, getCash, createSettlement } = require("../controllers/cash.controller");
const { protect, restrictTo } = require("../middlewares/auth");
const validateObjectId = require("../middlewares/validateObjectId");

// One line protects EVERY route below: must be logged in AND be an admin.
// A new admin route added later is safe by default.
router.use(protect, restrictTo("admin"));

router.get("/dashboard", getDashboard);
router.get("/products", listProducts);
router.get("/products/:id", validateObjectId, getProduct);
router.get("/users", listUsers);
router.get("/users/:id", validateObjectId, getUser);
router.patch("/users/:id", validateObjectId, updateUser);
router.delete("/users/:id", validateObjectId, deleteUser);
router.get("/delivery-men", listDeliveryMen);
router.post("/delivery-men", createDeliveryMan);
router.patch("/delivery-men/:id", validateObjectId, updateDeliveryMan);

router.get("/cash", listCash);
router.get("/cash/:id", validateObjectId, getCash);
router.post("/cash/:id/settlements", validateObjectId, createSettlement);

router.get("/orders/:id", validateObjectId, getOrder);
router.delete("/orders/:id", validateObjectId, deleteOrder);

router.get("/coupons", listCoupons);
router.post("/coupons", createCoupon);
router.patch("/coupons/:id", validateObjectId, updateCoupon);
router.delete("/coupons/:id", validateObjectId, deleteCoupon);

router.get("/contact-requests", listContactRequests);
router.get("/subscribers", listSubscribers);
router.get("/subscribers/export", exportSubscribers);
router.delete("/subscribers/:id", validateObjectId, deleteSubscriber);
router.get("/pages", listAdminPages);
router.post("/pages", createPage);
router.patch("/pages/:id", validateObjectId, updatePage);
router.delete("/pages/:id", validateObjectId, deletePage);

// Landing pages (one-product sales pages)
router.get("/landing-pages", landing.listAdmin);
router.get("/landing-pages/:id", validateObjectId, landing.getAdmin);
router.post("/landing-pages", landing.create);
router.patch("/landing-pages/:id", validateObjectId, landing.update);
router.delete("/landing-pages/:id", validateObjectId, landing.remove);
router.get("/reviews", listAdminReviews);
router.patch("/reviews/:id", validateObjectId, setReviewFeatured);
router.get("/manual-reviews", listManualReviews);
router.post("/manual-reviews", createManualReview);
router.patch("/manual-reviews/:id", validateObjectId, updateManualReview);
router.delete("/manual-reviews/:id", validateObjectId, deleteManualReview);

router.get("/blogs", listBlogs);
router.post("/blogs/image", uploadBlogImage, uploadCover);
router.post("/blogs", createBlog);
router.patch("/blogs/:id", validateObjectId, updateBlog);
router.delete("/blogs/:id", validateObjectId, deleteBlog);

router.get("/settings", getAdminSettings);
router.patch("/settings", updateSettings);

router.get("/banners", listAllBanners);
router.post("/banners/image", uploadBannerImageMiddleware, uploadBannerImage);
router.post("/banners", createBanner);
router.patch("/banners/:id", validateObjectId, updateBanner);
router.delete("/banners/:id", validateObjectId, deleteBanner);

// Flash deal banners use the same image upload as banners: POST /api/admin/banners/image
router.get("/flash-deals", listAllDeals);
router.post("/flash-deals", createDeal);
router.patch("/flash-deals/:id", validateObjectId, updateDeal);
router.delete("/flash-deals/:id", validateObjectId, deleteDeal);

// Order list/status admin routes: GET /api/orders/all and PATCH /api/orders/:id/status

module.exports = router;
