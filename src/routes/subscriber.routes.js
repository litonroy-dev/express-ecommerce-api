const router = require("express").Router();
const { subscribe } = require("../controllers/subscriber.controller");
const { subscribeLimiter } = require("../middlewares/rateLimiters");

router.post("/", subscribeLimiter, subscribe);

module.exports = router;
