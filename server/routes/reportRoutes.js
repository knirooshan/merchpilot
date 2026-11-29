const express = require("express");
const router = express.Router();
const {
  getDashboardStats,
  getSalesReport,
  getProfitLossReport,
  getOutstandingSummary,
  getTaxSummaryReport,
} = require("../controllers/reportController");
const { protect } = require("../middleware/authMiddleware");

router.get("/dashboard", protect, getDashboardStats);
router.get("/sales", protect, getSalesReport);
router.get("/profit-loss", protect, getProfitLossReport);
router.get("/outstanding", protect, getOutstandingSummary);
router.get("/tax", protect, getTaxSummaryReport);

module.exports = router;
