const express = require("express");
const router = express.Router();
const {
  getGRNs,
  getGRNById,
  createGRN,
  updateGRN,
  confirmGRN,
  cancelGRN,
  deleteGRN,
} = require("../controllers/grnController");
const { protect, admin } = require("../middleware/authMiddleware");

router.route("/").get(protect, getGRNs).post(protect, createGRN);
router.post("/:id/confirm", protect, confirmGRN);
router.post("/:id/cancel", protect, cancelGRN);
router
  .route("/:id")
  .get(protect, getGRNById)
  .put(protect, updateGRN)
  .delete(protect, admin, deleteGRN);

module.exports = router;
