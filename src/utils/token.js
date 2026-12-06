const jwt = require("jsonwebtoken");

// Create a signed token that stores the user's id.
// Only our server knows JWT_SECRET, so nobody else can create a valid token.
exports.signToken = (userId) =>
  jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    algorithm: "HS256", // say it explicitly instead of trusting defaults
    expiresIn: process.env.JWT_EXPIRES_IN,
  });

// Options for the cookie that will carry the token.
exports.cookieOptions = {
  httpOnly: true, // browser JavaScript cannot read it (protects against XSS)
  secure: process.env.NODE_ENV === "production", // HTTPS only in production
  sameSite: "lax", // basic protection against CSRF
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days, same as JWT_EXPIRES_IN
};

// One cookie per panel, so an admin, a delivery man and a customer can all be
// logged in at the same time in ONE browser without overwriting each other.
//   X-Panel header (sent by the frontend from the page URL): admin | delivery | shop
const PANEL_COOKIES = {
  admin: "token_admin",
  delivery: "token_delivery",
  shop: "token_customer",
};
exports.ALL_COOKIES = Object.values(PANEL_COOKIES);

// Cookie that a request from this panel reads (unknown/missing header = shop)
exports.cookieForPanel = (panel) => PANEL_COOKIES[panel] || PANEL_COOKIES.shop;

// Cookie a user gets at login, decided by the user's role
exports.cookieForRole = (role) =>
  role === "admin" ? PANEL_COOKIES.admin : role === "delivery" ? PANEL_COOKIES.delivery : PANEL_COOKIES.shop;
