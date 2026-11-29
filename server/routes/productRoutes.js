const express = require("express");
const router = express.Router();
const {
  getProducts,
  syncProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  pushToMedusa,
  pushAllToMedusa,
  toggleMedusaSync,
} = require("../controllers/productController");
const { protect, admin, authorize } = require("../middleware/authMiddleware");

router
  .route("/")
  .get(protect, getProducts)
  .post(protect, authorize("admin", "manager"), createProduct);
router.route("/sync").post(protect, admin, syncProducts);
router.route("/push-medusa-all").post(protect, admin, pushAllToMedusa);
router
  .route("/:id")
  .put(protect, authorize("admin", "manager"), updateProduct)
  .delete(protect, admin, deleteProduct);
router.route("/:id/push-medusa").post(protect, admin, pushToMedusa);
router.route("/:id/toggle-medusa-sync").patch(protect, admin, toggleMedusaSync);

module.exports = router;
