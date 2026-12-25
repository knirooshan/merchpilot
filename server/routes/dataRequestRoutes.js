const express = require("express");
const router = express.Router();
const {
  getDataRequests,
  createDataRequest,
  updateDataRequest,
} = require("../controllers/dataRequestController");
const { protect, admin } = require("../middleware/authMiddleware");

router.use(protect, admin);

router.route("/").get(getDataRequests).post(createDataRequest);
router.route("/:id").put(updateDataRequest);

module.exports = router;
