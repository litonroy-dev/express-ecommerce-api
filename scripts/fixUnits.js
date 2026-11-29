// One-off: converts legacy unit values (e.g. "l") on products, carts and orders
// to the values allowed by src/constants/units.js.
// Usage: npm run fix-units
const mongoose = require("mongoose");
const Product = require("../src/models/Product");

const ALIASES = { l: "litre", L: "litre", ltr: "litre", liter: "litre", pcs: "piece", pc: "piece" };

async function run() {
  await mongoose.connect(process.env.MONGO_URI);
  for (const [from, to] of Object.entries(ALIASES)) {
    const res = await Product.collection.updateMany({ unit: from }, { $set: { unit: to } });
    if (res.modifiedCount) console.log(`products: "${from}" -> "${to}" (${res.modifiedCount})`);
    const cart = await mongoose.connection.collection("carts").updateMany(
      { "items.unit": from },
      { $set: { "items.$[i].unit": to } },
      { arrayFilters: [{ "i.unit": from }] }
    );
    if (cart.modifiedCount) console.log(`carts: "${from}" -> "${to}" (${cart.modifiedCount})`);
  }
  console.log("Done");
}

run()
  .catch((err) => console.error(err.message))
  .finally(() => mongoose.disconnect());
