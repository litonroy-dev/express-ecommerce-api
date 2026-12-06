const { z } = require("zod");

// Query of GET /api/delivery/orders
// tab: active = still to deliver, done = delivered, failed = delivery failed
const deliveryOrdersQuerySchema = z.object({
  tab: z.enum(["active", "done", "failed"]).default("active"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

// Body of PATCH /api/delivery/orders/:id/status
const deliveryStatusSchema = z
  .object({
    status: z.enum(["out_for_delivery", "delivered", "failed"]),
    reason: z.string().trim().min(3, "Please write why").max(300).optional(),
  })
  .refine((d) => d.status !== "failed" || !!d.reason, {
    path: ["reason"],
    message: "Please tell why the delivery failed",
  });

module.exports = { deliveryOrdersQuerySchema, deliveryStatusSchema };
