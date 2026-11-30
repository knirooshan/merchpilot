const express = require("express");
const router = express.Router();
const {
  getPurchaseOrders,
  getPurchaseOrderById,
  createPurchaseOrder,
  updatePurchaseOrder,
  deletePurchaseOrder,
} = require("../controllers/purchaseOrderController");
const { protect, admin } = require("../middleware/authMiddleware");

router
  .route("/")
  .get(protect, getPurchaseOrders)
  .post(protect, createPurchaseOrder);

router
  .route("/:id")
  .get(protect, getPurchaseOrderById)
  .put(protect, updatePurchaseOrder)
  .delete(protect, admin, deletePurchaseOrder);

module.exports = router;
