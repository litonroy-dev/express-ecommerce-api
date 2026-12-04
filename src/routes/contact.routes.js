const router = require("express").Router();
const { createContactRequest } = require("../controllers/contact.controller");
const { contactLimiter } = require("../middlewares/rateLimiters");

router.post("/", contactLimiter, createContactRequest);

module.exports = router;
