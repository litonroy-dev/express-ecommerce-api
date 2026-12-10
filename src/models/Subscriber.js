const mongoose = require("mongoose");

// A visitor who left an email address and/or a WhatsApp number to get offers.
// A field that is not given is left out (not saved as ""), so the unique indexes below only apply to real values.
const subscriberSchema = new mongoose.Schema(
  {
    email: { type: String, trim: true, lowercase: true, maxlength: 254, unique: true, sparse: true },
    // digits only, with country code when the customer typed one (e.g. 8801778992080)
    phone: { type: String, trim: true, maxlength: 20, unique: true, sparse: true },
    source: { type: String, trim: true, maxlength: 30, default: "footer" },
  },
  { timestamps: true }
);

subscriberSchema.index({ createdAt: -1 });

module.exports = mongoose.model("Subscriber", subscriberSchema);
