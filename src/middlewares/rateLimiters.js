const rateLimit = require("express-rate-limit");

// Rate limiting = "one IP address may only send N requests in a time window".
// It slows down password guessing, spam sign-ups and scrapers.
// When the limit is passed, the client gets 429 Too Many Requests.
// (Counters live in server memory, so a server restart resets them.)
const createLimiter = ({ windowMs, limit, message, ...rest }) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7", // tells the client how many requests are left (RateLimit header)
    legacyHeaders: false, // don't send the old X-RateLimit-* headers
    message: { success: false, message },
    ...rest,
  });

// For the whole API: generous, only stops abuse
exports.globalLimiter = createLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 300,
  message: "Too many requests, please try again later",
});

// Login: 10 FAILED attempts per 15 minutes. Successful logins are not counted,
// so a real customer is never blocked, but password guessing is.
exports.loginLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  message: "Too many login attempts, please try again in 15 minutes",
});

// Coupon check: 20 tries per 15 minutes, so nobody can guess coupon codes
exports.couponLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: "Too many coupon attempts, please try again later",
});

// Forgot password: 5 emails per hour per IP, so nobody can spam someone's inbox
exports.forgotPasswordLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  message: "Too many password reset requests, please try again later",
});

// Reset password: 10 tries per 15 minutes
exports.resetPasswordLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: "Too many attempts, please try again later",
});

// Change password: only wrong current-password guesses count
exports.changePasswordLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  message: "Too many attempts, please try again later",
});

// Register: 5 accounts per hour per IP stops bots from creating fake accounts
exports.registerLimiter = createLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 10,
  message: "Too many accounts created from this IP, please try again later",
});

// Public order tracking: only wrong guesses count, so a real customer is never blocked
// but nobody can brute-force order numbers + emails.
exports.trackOrderLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  message: "Too many attempts, please try again in 15 minutes",
});

// Contact form: limit automated submissions without blocking normal customers.
exports.contactLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  message: "Too many contact requests, please try again later",
});

// Offers sign-up (footer): a few tries per hour per IP, so the list cannot be filled with junk
exports.subscribeLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  message: "Too many sign-up attempts, please try again later",
});

// Landing page orders have no login, so limit them per IP to stop spam and fake orders
exports.landingOrderLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  limit: 15,
  message: "Too many orders from this connection, please try again later",
});
