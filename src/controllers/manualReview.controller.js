const ManualReview = require("../models/ManualReview");
const {
  listManualReviewsSchema,
  createManualReviewSchema,
  updateManualReviewSchema,
} = require("../validators/manualReview.validator");
const sendValidationError = require("../utils/sendValidationError");

const notFound = (res) => res.status(404).json({ success: false, message: "Manual review not found" });

// GET /api/admin/manual-reviews?page=1&limit=20
exports.listManualReviews = async (req, res) => {
  const result = listManualReviewsSchema.safeParse(req.query);
  if (!result.success) return sendValidationError(res, result.error);
  const { page, limit } = result.data;
  const [reviews, total] = await Promise.all([
    ManualReview.find()
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    ManualReview.countDocuments(),
  ]);

  res.json({
    success: true,
    reviews,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
};

// POST /api/admin/manual-reviews
exports.createManualReview = async (req, res) => {
  const result = createManualReviewSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);
  if (result.data.isFeatured && result.data.rating < 4) {
    return res.status(400).json({ success: false, message: "Only reviews rated 4 stars or higher can be featured" });
  }
  const review = await ManualReview.create(result.data);
  res.status(201).json({ success: true, review });
};

// PATCH /api/admin/manual-reviews/:id
exports.updateManualReview = async (req, res) => {
  const result = updateManualReviewSchema.safeParse(req.body);
  if (!result.success) return sendValidationError(res, result.error);

  const review = await ManualReview.findById(req.params.id);
  if (!review) return notFound(res);
  const nextRating = result.data.rating ?? review.rating;
  const nextFeatured = result.data.isFeatured ?? review.isFeatured;
  if (nextFeatured && nextRating < 4) {
    return res.status(400).json({ success: false, message: "Only reviews rated 4 stars or higher can be featured" });
  }

  Object.assign(review, result.data);
  await review.save();
  res.json({ success: true, review });
};

// DELETE /api/admin/manual-reviews/:id
exports.deleteManualReview = async (req, res) => {
  const review = await ManualReview.findByIdAndDelete(req.params.id);
  if (!review) return notFound(res);
  res.json({ success: true, message: "Manual review deleted" });
};
