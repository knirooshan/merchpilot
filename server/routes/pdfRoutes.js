const express = require("express");
const router = express.Router();
const {
  getInvoicePDF,
  getQuotationPDF,
  getSalesReportPDF,
  getProfitLossReportPDF,
  getOutstandingReportPDF,
} = require("../controllers/pdfController");
const { protect, authorize } = require("../middleware/authMiddleware");

router.post("/invoice/:id", protect, getInvoicePDF);
router.post("/quotation/:id", protect, getQuotationPDF);
router.post(
  "/sales-report",
  protect,
  authorize("admin", "manager"),
  getSalesReportPDF,
);
router.post(
  "/profit-loss-report",
  protect,
  authorize("admin", "manager"),
  getProfitLossReportPDF,
);
router.post(
  "/outstanding-report",
  protect,
  authorize("admin", "manager"),
  getOutstandingReportPDF,
);

module.exports = router;
