const { getTenantModels } = require("../models/tenantModels");

const MAX_EXTENSION_MONTHS = 2; // 1 month + up to 2 more = 3 months total

// @desc    List data requests (open first, then by due date)
// @route   GET /api/data-requests
// @access  Private/Admin
const getDataRequests = async (req, res) => {
  try {
    const { DataRequest } = getTenantModels(req.dbConnection);
    const { status } = req.query;
    const filter = {};
    if (status && status !== "all") filter.status = status;

    const requests = await DataRequest.find(filter)
      .populate("customer", "firstName lastName billing.company")
      .populate("handledBy", "name")
      .sort({ status: 1, dueAt: 1 });

    res.json(requests);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Log a new data request
// @route   POST /api/data-requests
// @access  Private/Admin
const createDataRequest = async (req, res) => {
  try {
    const { DataRequest } = getTenantModels(req.dbConnection);
    const { type, customer, subjectName, subjectContact, details, receivedAt } =
      req.body;

    if (!type || !subjectName) {
      return res
        .status(400)
        .json({ message: "Request type and the person's name are required" });
    }

    const request = await DataRequest.create({
      type,
      customer: customer || undefined,
      subjectName,
      subjectContact,
      details,
      receivedAt: receivedAt ? new Date(receivedAt) : new Date(),
    });

    res.status(201).json(request);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Update a data request (extend, complete or refuse)
// @route   PUT /api/data-requests/:id
// @access  Private/Admin
const updateDataRequest = async (req, res) => {
  try {
    const { DataRequest } = getTenantModels(req.dbConnection);
    const request = await DataRequest.findById(req.params.id);
    if (!request) {
      return res.status(404).json({ message: "Data request not found" });
    }

    const { status, outcome, details, extendMonths } = req.body;

    if (extendMonths !== undefined) {
      const months = Number(extendMonths);
      if (!Number.isInteger(months) || months < 1 || months > MAX_EXTENSION_MONTHS) {
        return res
          .status(400)
          .json({ message: "An extension can be 1 or 2 months" });
      }
      if (new Date() > request.dueAt) {
        return res.status(400).json({
          message:
            "The first month has passed. Extensions must be given before it ends.",
        });
      }
      const extended = new Date(request.dueAt);
      extended.setMonth(extended.getMonth() + months);
      request.extendedDueAt = extended;
    }

    if (details !== undefined) request.details = details;
    if (outcome !== undefined) request.outcome = outcome;

    if (status && status !== request.status) {
      if (!["open", "completed", "refused"].includes(status)) {
        return res.status(400).json({ message: "Invalid status" });
      }
      if (status === "refused" && !(outcome || request.outcome)) {
        return res
          .status(400)
          .json({ message: "Give the reason for refusing the request" });
      }
      request.status = status;
      request.completedAt = status === "open" ? null : new Date();
      request.handledBy = req.user?._id;
    }

    const saved = await request.save();
    res.json(saved);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

module.exports = { getDataRequests, createDataRequest, updateDataRequest };
