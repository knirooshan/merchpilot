const express = require("express");
const router = express.Router();
const {
  getCustomers,
  getCustomerById,
  createCustomer,
  updateCustomer,
  deleteCustomer,
  syncCustomers,
  getCustomerSummary,
  anonymiseCustomer,
  exportCustomerData,
} = require("../controllers/customerController");
const { protect, admin, authorize } = require("../middleware/authMiddleware");

router.route("/").get(protect, getCustomers).post(protect, createCustomer);
router.route("/sync").post(protect, admin, syncCustomers);
router.route("/:id/summary").get(protect, getCustomerSummary);
router.route("/:id/anonymise").post(protect, admin, anonymiseCustomer);
router
  .route("/:id/export")
  .get(protect, authorize("admin", "manager"), exportCustomerData);
router
  .route("/:id")
  .get(protect, getCustomerById)
  .put(protect, updateCustomer)
  .delete(protect, admin, deleteCustomer);

module.exports = router;
