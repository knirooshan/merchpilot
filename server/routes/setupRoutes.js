const express = require("express");
const router = express.Router();
const {
  validatePasskey,
  completeSetup,
} = require("../controllers/setupController");
const { rateLimit } = require("../middleware/rateLimit");

const setupLimiter = rateLimit({ name: "setup", windowMs: 15 * 60 * 1000, max: 10 });

// These routes are technically "public" but guarded by tenantMiddleware's subdomain logic
// and the controller's passkey validation.
router.post("/validate", setupLimiter, validatePasskey);
router.post("/complete", setupLimiter, completeSetup);

module.exports = router;
