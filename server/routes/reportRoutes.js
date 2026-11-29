const express = require("express");
const router = express.Router();
const {
  getDashboardStats,
  getSalesReport,
  getProfitLossReport,
  getOutstandingSummary,
  getTaxSummaryReport,
} = require("../controllers/reportController");
const { protect, authorize } = require("../middleware/authMiddleware");

router.use(protect, authorize("admin", "manager"));

router.get("/dashboard", getDashboardStats);
router.get("/sales", getSalesReport);
router.get("/profit-loss", getProfitLossReport);
router.get("/outstanding", getOutstandingSummary);
router.get("/tax", getTaxSummaryReport);

module.exports = router;
