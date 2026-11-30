const express = require("express");
const router = express.Router();
const {
  getSupplierPayments,
  createSupplierPayment,
  updateSupplierPayment,
  deleteSupplierPayment,
} = require("../controllers/supplierPaymentController");
const { protect, admin } = require("../middleware/authMiddleware");

router
  .route("/")
  .get(protect, getSupplierPayments)
  .post(protect, createSupplierPayment);

router
  .route("/:id")
  .put(protect, updateSupplierPayment)
  .delete(protect, admin, deleteSupplierPayment);

module.exports = router;
