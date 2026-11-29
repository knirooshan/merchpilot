const express = require("express");
const router = express.Router();
const {
  getInvoices,
  getInvoiceById,
  createInvoice,
  updateInvoice,
  updateInvoiceStatus,
  writeOffInvoice,
  createCreditNote,
  deleteInvoice,
} = require("../controllers/invoiceController");
const { protect, admin, authorize } = require("../middleware/authMiddleware");

router.route("/").get(protect, getInvoices).post(protect, createInvoice);
router
  .route("/:id")
  .get(protect, getInvoiceById)
  .put(protect, updateInvoice)
  .delete(protect, admin, deleteInvoice);
router.route("/:id/status").put(protect, updateInvoiceStatus);
router
  .route("/:id/write-off")
  .put(protect, authorize("admin", "manager"), writeOffInvoice);
router
  .route("/:id/credit-note")
  .post(protect, authorize("admin", "manager"), createCreditNote);

module.exports = router;
