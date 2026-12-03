const Review = require("../models/Review");
const { listAdminReviewsSchema, featureReviewSchema } = require("../validators/adminReview.validator");
const sendValidationError = require("../utils/sendValidationError");

const notFound = (res) => res.status(404).json({ success: false, message: "Review not found" });

// GET /api/admin/reviews?page=1&limit=20
exports.listAdminReviews = async (req, res) => {
  const result = listAdminReviewsSchema.safeParse(req.query);
  if (!result.success) return sendValidationError(res, result.error);
  const { page, limit } = result.data;
  const [reviews, total] = await Promise.all([
    Review.find()
      .populate("user", "name")
      .populate("product", "name slug")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Review.countDocuments(),
  ]);

  res.json({
    success: true,
    reviews,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
};

// PATCH /api/admin/reviews/:id ? curate written reviews for the homepage.
exports.setReviewFeatured = async (req, res) => {
  const result = featureReviewSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);

  const review = await Review.findById(req.params.id);
  if (!review) return notFound(res);
  if (result.data.isFeatured && !review.comment.trim()) {
    return res.status(400).json({ success: false, message: "Only written reviews can be featured" });
  }
  if (result.data.isFeatured && review.rating < 4) {
    return res.status(400).json({ success: false, message: "Only reviews rated 4 stars or higher can be featured" });
  }

  review.isFeatured = result.data.isFeatured;
  await review.save();
  await review.populate("user", "name");
  await review.populate("product", "name slug");
  res.json({ success: true, review });
};
