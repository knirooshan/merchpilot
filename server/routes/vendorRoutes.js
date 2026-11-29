const express = require("express");
const router = express.Router();
const {
  getVendors,
  getVendorById,
  createVendor,
  updateVendor,
  deleteVendor,
  getVendorSummary,
} = require("../controllers/vendorController");
const { protect, admin, authorize } = require("../middleware/authMiddleware");

router
  .route("/")
  .get(protect, getVendors)
  .post(protect, authorize("admin", "manager"), createVendor);
router.route("/:id/summary").get(protect, getVendorSummary);
router
  .route("/:id")
  .get(protect, getVendorById)
  .put(protect, authorize("admin", "manager"), updateVendor)
  .delete(protect, admin, deleteVendor);

module.exports = router;
