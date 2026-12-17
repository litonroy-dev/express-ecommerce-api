// Runs once when the server starts. If something important is missing or weak,
// we stop immediately with a clear message ("fail fast"), instead of
// failing in strange ways later, when a customer is already using the site.
module.exports = function checkEnv() {
  const errors = [];

  for (const name of ["MONGO_URI", "JWT_SECRET", "JWT_EXPIRES_IN", "CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]) {
    if (!process.env[name]) errors.push(`${name} is missing in .env`);
  }

  // A short secret can be guessed, and then anyone could create valid login tokens
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32) {
    errors.push("JWT_SECRET must be at least 32 characters");
  }

  if (process.env.NODE_ENV === "production" && !process.env.CLIENT_URL) {
    errors.push("CLIENT_URL is required in production (it is used for CORS)");
  }

  // Without email settings, reset emails are only printed in the terminal: fine for development,
  // but in production customers would never receive them.
  if (process.env.NODE_ENV === "production" && !process.env.SMTP_HOST && !process.env.BREVO_API_KEY) {
    errors.push("Set BREVO_API_KEY and EMAIL_FROM, or SMTP_HOST, SMTP_USER, SMTP_PASS and EMAIL_FROM");
  }

  // Online payment (SSLCommerz). Optional: without these, only cash on delivery works.
  const sslVars = ["SSLCOMMERZ_STORE_ID", "SSLCOMMERZ_STORE_PASSWORD"];
  if (sslVars.some((n) => process.env[n]) && !sslVars.every((n) => process.env[n])) {
    errors.push("Set both SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD (or neither)");
  }
  // PAYMENT_TEST_MODE=true lets a deployed (production) server use SSLCOMMERZ_MOCK / sandbox
  // for testing. Remove it (or set false) before real customers use the site.
  const paymentTestMode = process.env.PAYMENT_TEST_MODE === "true";
  if (paymentTestMode && process.env.NODE_ENV === "production") {
    console.warn("WARNING: PAYMENT_TEST_MODE is on. Fake/sandbox payments are allowed. Turn it off for real customers.");
  }
  if (!paymentTestMode && process.env.NODE_ENV === "production" && process.env.SSLCOMMERZ_MOCK === "true") {
    errors.push("SSLCOMMERZ_MOCK must not be true in production (it would let anyone fake a payment). Set PAYMENT_TEST_MODE=true only for testing");
  }
  if (!paymentTestMode && process.env.NODE_ENV === "production" && process.env.SSLCOMMERZ_STORE_ID) {
    if (process.env.SSLCOMMERZ_SANDBOX !== "false") {
      errors.push("SSLCOMMERZ_SANDBOX must be false in production. Set PAYMENT_TEST_MODE=true only for testing");
    }
    if (!process.env.BASE_URL || !process.env.BASE_URL.startsWith("https://")) {
      errors.push("BASE_URL must be the public https URL of this API (SSLCommerz calls it back)");
    }
  }

  if (errors.length > 0) {
    console.error("Environment problems:\n - " + errors.join("\n - "));
    process.exit(1);
  }
};
