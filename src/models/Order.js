const mongoose = require("mongoose");
const UNITS = require("../constants/units");
const { ORDER_STATUSES, PAYMENT_METHODS, PAYMENT_STATUSES } = require("../constants/order");

// A line of the order. Unlike the cart, we COPY name, price, etc. into the order
// ("snapshot"). Later the admin may change the price or delete the product,
// but this order must still show what the customer really bought and paid.
const orderItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    // Chosen variant (e.g. "500 gm"), copied like the other fields. null = no variants.
    variant: { type: mongoose.Schema.Types.ObjectId, default: null },
    variantLabel: { type: String },
    name: { type: String, required: true },
    slug: { type: String },
    image: { type: String },
    unit: { type: String, enum: UNITS, required: true },
    unitSize: { type: Number },
    price: { type: Number, required: true }, // price per unit AT THE TIME of ordering
    quantity: { type: Number, required: true },
    lineTotal: { type: Number, required: true }, // price * quantity
  },
  { _id: false }
);

const shippingAddressSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true },
    phone: { type: String, required: true },
    address: { type: String, required: true }, // house, road, village...
    city: { type: String }, // optional: landing page orders do not ask for it
    area: { type: String },
    postalCode: { type: String },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    // Human-friendly number to show the customer, e.g. "ORD-20261120-4F2A9C"
    orderNumber: { type: String, required: true, unique: true },
    // The account that ordered. null = guest order (landing page checkout, no login).
    // The customer's name and phone are always in shippingAddress, so a guest order is complete.
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

    // Where the order came from, and (for landing orders) which landing page
    source: { type: String, enum: ["web", "landing"], default: "web", index: true },
    landingPage: { type: mongoose.Schema.Types.ObjectId, ref: "LandingPage", default: null },

    items: { type: [orderItemSchema], required: true },
    shippingAddress: { type: shippingAddressSchema, required: true },
    note: { type: String },

    // ---- Money ----
    subtotal: { type: Number, required: true }, // sum of lineTotals
    // The coupon code that was used (copied, like the items) and the money it saved
    couponCode: { type: String },
    discount: { type: Number, default: 0 },
    // Why there is a discount when it is not a coupon (e.g. a landing page combo discount)
    discountLabel: { type: String },
    // Tax amount (from the shop settings at order time). Added to the total only when
    // taxInclusive is false; otherwise it is already inside the prices.
    tax: { type: Number, default: 0 },
    taxInclusive: { type: Boolean, default: true },
    shippingFee: { type: Number, required: true },
    total: { type: Number, required: true }, // subtotal - discount (+ tax) + shippingFee

    paymentMethod: { type: String, enum: PAYMENT_METHODS, default: "cod" },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: "pending", index: true },
    // Online payment only: the latest gateway transaction and when the money arrived
    transactionId: { type: String },
    gatewayValId: { type: String },
    paidAt: { type: Date },
    // Set by the admin when the money was sent back (paymentStatus "refunded")
    refundedAt: { type: Date },
    refundNote: { type: String, trim: true, maxlength: 300 }, // e.g. the refund reference from the gateway panel

    status: { type: String, enum: ORDER_STATUSES, default: "pending" },

    // Delivery man (a User with role "delivery") chosen by an admin. null = not assigned yet.
    deliveryMan: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    assignedAt: { type: Date },
    deliveredAt: { type: Date },
    // Why the delivery failed (set when status becomes "failed")
    failReason: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true }
);

// "Show MY orders, newest first" is the most common query, so index it.
orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 }); // admin: filter by status
orderSchema.index({ deliveryMan: 1, status: 1 }); // delivery man: "my orders"
orderSchema.index({ user: 1, couponCode: 1 }); // "how many times did this user use this coupon?"

module.exports = mongoose.model("Order", orderSchema);
