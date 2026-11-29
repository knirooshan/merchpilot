const express = require("express");
const router = express.Router();
const {
  getQuotations,
  getQuotationById,
  createQuotation,
  updateQuotationStatus,
  updateQuotation,
  deleteQuotation,
} = require("../controllers/quotationController");
const { protect, admin } = require("../middleware/authMiddleware");

router.route("/").get(protect, getQuotations).post(protect, createQuotation);
router
  .route("/:id")
  .get(protect, getQuotationById)
  .put(protect, updateQuotation)
  .delete(protect, admin, deleteQuotation);
router.route("/:id/status").put(protect, updateQuotationStatus);

module.exports = router;
