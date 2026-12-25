const express = require("express");
const router = express.Router();
const {
  loginUser,
  registerUser,
  logoutUser,
  verifyToken,
} = require("../controllers/authController");
const { protect, admin } = require("../middleware/authMiddleware");
const { rateLimit } = require("../middleware/rateLimit");

const loginLimiter = rateLimit({ name: "login", windowMs: 15 * 60 * 1000, max: 10 });

router.post("/login", loginLimiter, loginUser);
router.post("/register", protect, admin, registerUser);
router.post("/logout", protect, logoutUser);
router.get("/verify", protect, verifyToken);

module.exports = router;
