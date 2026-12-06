// One-time: landing pages used to have ONE "product". Now they have a "products" list.
// This turns product: X into products: [X]. Safe to run again (it skips converted pages).
// Run:  node --env-file=.env scripts/migrateLandingProducts.js
const mongoose = require("mongoose");

(async () => {
  await mongoose.connect(process.env.MONGO_URI || process.env.MONGODB_URI);
  // Raw collection: the new schema no longer knows the old "product" field
  const col = mongoose.connection.collection("landingpages");
  const result = await col.updateMany(
    { product: { $exists: true }, products: { $exists: false } },
    [{ $set: { products: ["$product"] } }, { $unset: "product" }]
  );
  console.log(`Converted ${result.modifiedCount} landing page(s)`);
  await mongoose.disconnect();
})().catch((e) => { console.error(e.message); process.exit(1); });
