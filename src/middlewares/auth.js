const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { cookieForPanel } = require("../utils/token");

// protect: lets only logged-in users continue to the next handler.
// Usage: router.get("/me", protect, getMe)
exports.protect = async (req, res, next) => {
  // Step 1: find the token.
  // Browser frontend -> cookie. Postman / mobile app -> "Authorization: Bearer <token>"
  // One cookie per panel (admin / delivery / shop), chosen by the X-Panel header
  let token = req.cookies[cookieForPanel(req.headers["x-panel"])];

  const authHeader = req.headers.authorization;
  if (!token && authHeader?.startsWith("Bearer ")) {
    token = authHeader.split(" ")[1];
  }

  if (!token) {
    return res.status(401).json({ success: false, message: "Not logged in" });
  }

  // Step 2: verify the token (checks the signature and the expiry date)
  let decoded;
  try {
    // algorithms: only accept HS256. Without this, a forged token that claims
    // a different algorithm could be accepted in some libraries.
    decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    return res.status(401).json({ success: false, message: "Invalid or expired token" });
  }

  // Step 3: make sure the user still exists (could have been deleted)
  const user = await User.findById(decoded.id);
  if (!user) {
    return res.status(401).json({ success: false, message: "User no longer exists" });
  }

  // Step 3a: blocked by an admin
  if (user.isActive === false) {
    return res.status(403).json({ success: false, message: "Your account has been blocked" });
  }

  // Step 3b: if the password was changed (reset) AFTER this token was issued,
  // the token is old and must not work any more. (iat is in seconds)
  if (
    user.passwordChangedAt &&
    decoded.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)
  ) {
    return res.status(401).json({ success: false, message: "Password changed. Please log in again." });
  }

  // Step 4: attach the user to the request so next handlers can use req.user
  req.user = user;
  next();
};

// restrictTo: allows only the given roles. ALWAYS use it AFTER protect
// (protect is what sets req.user).
// Usage: router.post("/", protect, restrictTo("admin"), createProduct)
exports.restrictTo =
  (...roles) =>
  (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      // 401 = "who are you?"  403 = "I know you, but you are not allowed"
      return res.status(403).json({ success: false, message: "You do not have permission" });
    }
    next();
  };
