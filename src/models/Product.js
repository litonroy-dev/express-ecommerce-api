const mongoose = require("mongoose");
const UNITS = require("../constants/units");

// A size/pack of the product, e.g. "500 g", "1 kg", "2 kg". Each has its own price and stock.
// Mongoose gives every variant its own _id, which the cart and orders use to point at it.
const variantSchema = new mongoose.Schema({
  label: { type: String, required: true, trim: true }, // shown on the button: "500 gm"
  sku: { type: String, uppercase: true, trim: true },
  price: { type: Number, required: true, min: 0 },
  originalPrice: { type: Number, min: 0 }, // optional crossed-out price
  stock: { type: Number, default: 0, min: 0 },
  unitSize: { type: Number, min: 0 }, // e.g. 500 (with the product unit "g")
  minOrderQty: { type: Number, min: 0 }, // falls back to the product's minOrderQty
  isActive: { type: Boolean, default: true },
});

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },

    // URL-friendly name, e.g. "miniket-rice-5kg-a1b2"
    slug: { type: String, required: true, unique: true },

    description: { type: String, default: "" },

    // Points to a document in the "categories" collection.
    // .populate("category") swaps the id for the real category data.
    category: { type: mongoose.Schema.Types.ObjectId, ref: "Category", required: true },
    brand: { type: String, trim: true },

    // Stock Keeping Unit: your own product code, e.g. "RICE-MIN-5KG".
    // unique + sparse = must be unique, BUT products without a sku are allowed.
    sku: { type: String, unique: true, sparse: true, uppercase: true, trim: true },

    // ---- Price ----
    // "price" is ALWAYS what the customer pays now. Filtering and sorting use this field.
    price: { type: Number, required: true, min: 0 },
    // Optional old price, shown crossed out. Only set it when the product is on discount.
    originalPrice: { type: Number, min: 0 },

    // ---- Variants (optional) ----
    // When there are variants, the customer must choose one. The top-level price/originalPrice
    // /stock are then calculated automatically (see the pre-validate hook below):
    // price = the cheapest active variant ("From 120"), stock = total of all variants.
    variants: { type: [variantSchema], default: [] },

    // ---- How it is sold ----
    // Example: unit "g" + unitSize 500 -> "500 g pack".
    unit: { type: String, enum: UNITS, required: true },
    unitSize: { type: Number, default: 1, min: 0 },
    // Smallest quantity a customer can order (0.5 for loose vegetables sold by kg)
    minOrderQty: { type: Number, default: 1, min: 0 },

    // ---- Stock ----
    // Decimal is allowed because loose items are weighed (e.g. 12.5 kg)
    stock: { type: Number, default: 0, min: 0 },
    // When stock falls to this number or lower, the admin should restock
    lowStockThreshold: { type: Number, default: 5, min: 0 },

    // ---- Grocery details ----
    isPerishable: { type: Boolean, default: false }, // milk, eggs, vegetables...
    expiryDate: { type: Date }, // expired products are hidden from customers
    isOrganic: { type: Boolean, default: false },
    origin: { type: String, trim: true }, // e.g. "Dinajpur" or "Imported"

    images: { type: [String], default: [] },

    // ---- Reviews (kept up to date by review.controller.js) ----
    ratingAverage: { type: Number, default: 0, min: 0, max: 5 }, // e.g. 4.3
    ratingCount: { type: Number, default: 0, min: 0 },

    // true = shown in the "Featured" section of the home page (set by the admin)
    isFeatured: { type: Boolean, default: false },

    // false = hidden from customers (like a soft delete) without losing the data
    isActive: { type: Boolean, default: true },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  {
    timestamps: true,
    // Include virtual fields (like discountPercent) when we send the product as JSON
    toJSON: {
      virtuals: true,
      // A product WITHOUT variants still gets one "default variant" in the JSON, built from
      // its own price/stock, so the frontend can treat every product the same way.
      // Its _id is null: the cart then needs no variantId for it.
      transform: (doc, ret) => {
        if (!ret.variants || ret.variants.length === 0) {
          ret.variants = [
            {
              _id: null,
              isDefault: true,
              label: ret.unitSize && ret.unitSize !== 1 ? `${ret.unitSize} ${ret.unit}` : `1 ${ret.unit}`,
              sku: ret.sku,
              price: ret.price,
              originalPrice: ret.originalPrice ?? null,
              stock: ret.stock,
              unitSize: ret.unitSize,
              minOrderQty: ret.minOrderQty,
              isActive: true,
            },
          ];
        }
        return ret;
      },
    },
  }
);

// Virtual = a field calculated on the fly. It is NOT stored in MongoDB.
// originalPrice 200, price 150 -> 25 (%)
productSchema.virtual("discountPercent").get(function () {
  if (!this.originalPrice || this.originalPrice <= this.price) return 0;
  return Math.round(((this.originalPrice - this.price) / this.originalPrice) * 100);
});

// Virtual: is the product available to buy right now?
productSchema.virtual("inStock").get(function () {
  if (this.variants?.length > 0) {
    return this.variants.some(
      (v) => v.isActive !== false && v.stock >= (v.minOrderQty ?? this.minOrderQty)
    );
  }
  return this.stock >= this.minOrderQty;
});

// Keeps the top-level fields in sync with the variants, so filtering, sorting, the home
// page and the admin stock filters keep working without knowing about variants.
productSchema.pre("validate", function () {
  if (!this.variants || this.variants.length === 0) return;

  const active = this.variants.filter((v) => v.isActive !== false);
  const cheapest = (active.length ? active : this.variants).reduce((a, b) =>
    b.price < a.price ? b : a
  );
  this.price = cheapest.price;
  this.originalPrice = cheapest.originalPrice;
  this.stock = this.variants.reduce((sum, v) => sum + (v.isActive === false ? 0 : v.stock), 0);
});

// Indexes make filtering and sorting fast when there are many products.
productSchema.index({ category: 1 });
productSchema.index({ brand: 1 });
productSchema.index({ price: 1 });
productSchema.index({ createdAt: -1 });

module.exports = mongoose.model("Product", productSchema);
