const { z } = require("zod");
const { ORDER_STATUSES, PAYMENT_METHODS, PAYMENT_STATUSES } = require("../constants/order");
const { addressFields } = require("./address.validator");
const { objectId } = require("./common");

const shippingAddressSchema = z.object(addressFields);

// Body of POST /api/orders
// Notice: NO items, NO prices. The server takes them from the cart and the products.
// The delivery address is EITHER typed in (shippingAddress) OR picked from the
// address book (addressId), not both.
// Body of POST /api/orders/track (public: order number + the email of the account that ordered)
const trackOrderSchema = z
  .object({
    orderNumber: z.string().trim().min(1, "Order number is required").max(40).toUpperCase(),
    // Customers with an account use their email. Guest (landing page) orders have no email,
    // so they use the phone number they typed in the order form.
    email: z.string().trim().toLowerCase().email("Enter a valid email").optional(),
    phone: z.string().trim().regex(/^\+?\d{10,15}$/, "Invalid phone number").optional(),
  })
  .refine((data) => Boolean(data.email) !== Boolean(data.phone), {
    message: "Enter either your email or your phone number",
    path: ["email"],
  });

const createOrderSchema = z
  .object({
    shippingAddress: shippingAddressSchema.optional(),
    addressId: objectId.optional(),
    paymentMethod: z.enum(PAYMENT_METHODS).default("cod"),
    // Optional coupon. The server calculates the discount, the client never sends an amount.
    couponCode: z.string().trim().toUpperCase().optional(),
    note: z.string().trim().max(300, "Note can be at most 300 characters").optional(),
  })
  .refine((data) => Boolean(data.shippingAddress) !== Boolean(data.addressId), {
    message: "Send either shippingAddress or addressId (not both)",
    path: ["shippingAddress"],
  });

// Body of POST /api/orders/preview  (checkout page: "what will I pay?")
const previewOrderSchema = z.object({
  couponCode: z.string().trim().toUpperCase().optional(),
});

// Body of PATCH /api/orders/:id/status  (admin)
const updateStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES, `Status must be one of: ${ORDER_STATUSES.join(", ")}`),
});

// Query string of GET /api/orders and GET /api/orders/all
const listOrdersSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  status: z.enum(ORDER_STATUSES).optional(),
  // admin only: e.g. paymentStatus=refund_pending to find the refunds still to do
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  // admin only: a delivery man id, or "none" = orders nobody is assigned to
  deliveryMan: z.union([z.literal("none"), z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id")]).optional(),
});

// Body of PATCH /api/orders/:id/refund  (admin)
const refundSchema = z.object({
  note: z.string().trim().max(300, "Note is too long").optional(),
});

// Body of PATCH /api/orders/:id/assign   { deliveryMan: "<userId>" }  (null = remove)
const assignDeliverySchema = z.object({
  deliveryMan: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id").nullable(),
});

module.exports = {
  refundSchema,
  trackOrderSchema,
  createOrderSchema,
  previewOrderSchema,
  updateStatusSchema,
  listOrdersSchema,
  assignDeliverySchema,
};
