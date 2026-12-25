const express = require("express");
const {
  checkFirstRun,
  setupFirstUser,
} = require("../controllers/authController");
const { rateLimit } = require("../middleware/rateLimit");
const router = express.Router();

const firstRunLimiter = rateLimit({ name: "first-run", windowMs: 15 * 60 * 1000, max: 10 });

router.get("/check", checkFirstRun);
router.post("/setup", firstRunLimiter, setupFirstUser);

module.exports = router;
