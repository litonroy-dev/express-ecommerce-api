const UNITS = require("../constants/units");

// Older products may still carry a short unit ("pcs", "l"). Map them to the allowed values
// so an order can be saved. (npm run fix-units cleans the data itself.)
const ALIASES = { l: "litre", L: "litre", ltr: "litre", liter: "litre", pcs: "piece", pc: "piece" };

exports.normalizeUnit = (unit) => (UNITS.includes(unit) ? unit : ALIASES[unit] || unit);
