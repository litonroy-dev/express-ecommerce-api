const { z } = require("zod");

// "true" / "false" strings from the URL -> real booleans
const booleanString = z.enum(["true", "false"]).transform((v) => v === "true");

// Query string of GET /api/admin/products
// Example: ?stock=low&isActive=true&search=rice&page=1
const adminProductsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(), // matches name OR sku
  category: z.string().trim().optional(), // category slug
  isActive: booleanString.optional(), // false = show only hidden (deleted) products
  // in  = has stock
  // low = stock is above 0 but at or below the product's lowStockThreshold
  // out = stock is 0
  stock: z.enum(["in", "low", "out"]).optional(),
  sort: z.enum(["newest", "price_asc", "price_desc", "stock_asc"]).default("newest"),
});

// Query string of GET /api/admin/users
const adminUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(), // matches name OR email
  role: z.enum(["user", "admin", "delivery"]).optional(),
  isActive: booleanString.optional(), // false = show only blocked users
});

// Body of PATCH /api/admin/users/:id  (send one or both)
const updateUserSchema = z
  .object({
    role: z.enum(["user", "admin", "delivery"]),
    isActive: z.boolean(),
  })
  .partial()
  .strict()
  .refine((d) => Object.keys(d).length > 0, { message: "Nothing to update" });

// Query of GET /api/admin/delivery-men
const deliveryMenQuerySchema = z.object({
  search: z.string().trim().optional(), // name, email or phone
  isActive: booleanString.optional(),
});

// Body of POST /api/admin/delivery-men
const createDeliveryManSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().trim().toLowerCase().email("Invalid email address"),
  phone: z.string().trim().min(5, "Phone is required").max(30),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password must be at most 72 characters"),
});

// Body of PATCH /api/admin/delivery-men/:id  (send any of them)
const updateDeliveryManSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(5).max(30),
    isActive: z.boolean(),
    password: z.string().min(8).max(72),
  })
  .partial()
  .strict()
  .refine((d) => Object.keys(d).length > 0, { message: "Nothing to update" });

module.exports = {
  adminProductsQuerySchema,
  adminUsersQuerySchema,
  updateUserSchema,
  deliveryMenQuerySchema,
  createDeliveryManSchema,
  updateDeliveryManSchema,
};
