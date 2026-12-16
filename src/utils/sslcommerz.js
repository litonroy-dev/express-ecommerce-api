// Talks to the SSLCommerz gateway. Docs: https://developer.sslcommerz.com/doc/v4/
// Uses the built-in fetch (Node 18+), so no extra package is needed.

// SSLCOMMERZ_MOCK=true: a fake gateway for development when the real sandbox can't be reached.
// The customer is sent to a local test page (see payment.controller.js, mockPage) instead.
// It is refused in production (see checkEnv.js).
const isMock = () => process.env.SSLCOMMERZ_MOCK === "true";
exports.isMock = isMock;

const isSandbox = () => process.env.SSLCOMMERZ_SANDBOX !== "false";

const HOST = () => (isSandbox() ? "https://sandbox.sslcommerz.com" : "https://securepay.sslcommerz.com");

// true when the shop owner has put the gateway credentials in .env
exports.isConfigured = () =>
  isMock() || Boolean(process.env.SSLCOMMERZ_STORE_ID && process.env.SSLCOMMERZ_STORE_PASSWORD);

// Asks the gateway for a payment page.
// Returns { gatewayUrl, sessionKey }. Throws an Error if the gateway refuses.
exports.createSession = async ({ tranId, amount, order, customer, urls }) => {
  if (isMock()) {
    const base = new URL(urls.success).origin;
    return { gatewayUrl: `${base}/api/payments/mock/${tranId}`, sessionKey: "mock" };
  }
  const body = new URLSearchParams({
    store_id: process.env.SSLCOMMERZ_STORE_ID,
    store_passwd: process.env.SSLCOMMERZ_STORE_PASSWORD,
    total_amount: amount.toFixed(2),
    currency: "BDT",
    tran_id: tranId,
    success_url: urls.success,
    fail_url: urls.fail,
    cancel_url: urls.cancel,
    ipn_url: urls.ipn,
    shipping_method: "NO",
    product_name: `Order ${order.orderNumber}`,
    product_category: "general",
    product_profile: "general",
    cus_name: customer.name,
    cus_email: customer.email,
    cus_add1: customer.address,
    cus_city: customer.city || "Dhaka",
    cus_postcode: customer.postcode || "1000",
    cus_country: "Bangladesh",
    cus_phone: customer.phone,
  });

  const res = await fetch(`${HOST()}/gwprocess/v4/api.php`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));

  if (data.status !== "SUCCESS" || !data.GatewayPageURL) {
    throw new Error(`SSLCommerz refused the payment: ${data.failedreason || res.status}`);
  }
  return { gatewayUrl: data.GatewayPageURL, sessionKey: data.sessionkey };
};

// Asks the gateway: "was val_id really paid?" This is the ONLY thing we trust.
// The data that arrives at our callback URLs can be faked by anyone.
// Returns the gateway's answer, or null when it can't be checked.
exports.validatePayment = async (valId) => {
  if (isMock()) {
    // The fake val_id is "MOCK-<tranId>". Answer like the real gateway would.
    const Payment = require("../models/Payment");
    const payment = await Payment.findOne({ tranId: String(valId).replace(/^MOCK-/, "") });
    if (!payment || !String(valId).startsWith("MOCK-")) return { status: "INVALID_TRANSACTION" };
    return {
      status: "VALID",
      tran_id: payment.tranId,
      amount: payment.amount.toFixed(2),
      currency_type: "BDT",
      bank_tran_id: `MOCKBANK-${payment.tranId}`,
      card_type: "MOCK-Test",
    };
  }

  const url = new URL(`${HOST()}/validator/api/validationserverAPI.php`);
  url.searchParams.set("val_id", valId);
  url.searchParams.set("store_id", process.env.SSLCOMMERZ_STORE_ID);
  url.searchParams.set("store_passwd", process.env.SSLCOMMERZ_STORE_PASSWORD);
  url.searchParams.set("format", "json");

  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) return null;
  return res.json().catch(() => null);
};
