const { getTenantModels } = require("../models/tenantModels");
const {
  parseStartOfDay,
  parseEndOfDay,
  getTenantTimezone,
} = require("../utils/dateUtils");
const { getSafeTimezone } = require("../services/reportingService");

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function syncGRNPayments(GoodsReceivedNote, SupplierPayment, grnId) {
  const grn = await GoodsReceivedNote.findById(grnId);
  if (!grn) return null;

  const activePayments = await SupplierPayment.find({
    grn: grn._id,
    status: "active",
  }).select("_id amount");

  const amountPaid = round2(
    activePayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
  );
  grn.amountPaid = amountPaid;
  grn.payments = activePayments.map((p) => p._id);
  await grn.save();
  return grn;
}

// @desc    Get all supplier payments (paginated & filterable)
// @route   GET /api/supplier-payments
// @access  Private
const getSupplierPayments = async (req, res) => {
  try {
    const { SupplierPayment, Vendor, GoodsReceivedNote } = getTenantModels(
      req.dbConnection,
    );
    const {
      search,
      vendor,
      grn,
      method,
      startDate,
      endDate,
      page,
      limit,
      pageNumber,
      pageSize,
      paginate,
    } = req.query;

    const isPaginated =
      page !== undefined ||
      pageNumber !== undefined ||
      limit !== undefined ||
      pageSize !== undefined ||
      paginate === "true";

    const filter = { status: "active" };

    if (search && search.trim()) {
      const searchRegex = {
        $regex: escapeRegex(search.trim()),
        $options: "i",
      };
      const [matchingVendors, matchingGRNs] = await Promise.all([
        Vendor.find({ name: searchRegex }).select("_id"),
        GoodsReceivedNote.find({
          $or: [{ grnNumber: searchRegex }, { supplierInvoiceNumber: searchRegex }],
        }).select("_id"),
      ]);

      filter.$or = [
        { reference: searchRegex },
        { notes: searchRegex },
        { vendor: { $in: matchingVendors.map((v) => v._id) } },
        { grn: { $in: matchingGRNs.map((g) => g._id) } },
      ];
    }

    if (vendor && vendor !== "all") filter.vendor = vendor;
    if (grn && grn !== "all") filter.grn = grn;
    if (method && method !== "all") filter.method = method;

    if (startDate || endDate) {
      const timezone = getSafeTimezone(await getTenantTimezone(req.dbConnection));
      filter.date = {};
      if (startDate) filter.date.$gte = parseStartOfDay(startDate, timezone);
      if (endDate) filter.date.$lte = parseEndOfDay(endDate, timezone);
    }

    if (!isPaginated) {
      const payments = await SupplierPayment.find(filter)
        .populate("vendor", "name email")
        .populate("grn", "grnNumber supplierInvoiceNumber total balanceDue")
        .populate("purchaseOrder", "poNumber")
        .sort({ date: -1, createdAt: -1 });
      return res.json(payments);
    }

    const currentPage = Math.max(1, Number(page || pageNumber) || 1);
    const perPage = Math.max(1, Number(limit || pageSize) || 15);

    const total = await SupplierPayment.countDocuments(filter);
    const payments = await SupplierPayment.find(filter)
      .populate("vendor", "name email")
      .populate("grn", "grnNumber supplierInvoiceNumber total balanceDue")
      .populate("purchaseOrder", "poNumber")
      .sort({ date: -1, createdAt: -1 })
      .limit(perPage)
      .skip((currentPage - 1) * perPage);

    res.json({
      data: payments,
      total,
      page: currentPage,
      pages: Math.ceil(total / perPage) || 1,
      limit: perPage,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Record a supplier payment against a confirmed GRN
// @route   POST /api/supplier-payments
// @access  Private
const createSupplierPayment = async (req, res) => {
  try {
    const { SupplierPayment, GoodsReceivedNote } = getTenantModels(
      req.dbConnection,
    );
    const { grnId, amount, date, method, reference, notes } = req.body;

    if (!grnId) {
      return res.status(400).json({ message: "GRN ID is required" });
    }

    const grn = await GoodsReceivedNote.findById(grnId);
    if (!grn || grn.status === "deleted") {
      return res.status(404).json({ message: "GRN not found" });
    }
    if (grn.status !== "confirmed") {
      return res.status(400).json({
        message: "Payments can only be recorded against confirmed GRNs",
      });
    }

    const numericAmount = round2(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return res
        .status(400)
        .json({ message: "Payment amount must be greater than 0" });
    }

    const balanceDue = round2(
      grn.balanceDue !== undefined
        ? grn.balanceDue
        : (grn.total || 0) - (grn.amountPaid || 0),
    );
    if (numericAmount > balanceDue + 0.01) {
      return res.status(400).json({
        message: `Payment amount (${numericAmount}) exceeds remaining balance due (${balanceDue})`,
      });
    }

    const payment = new SupplierPayment({
      grn: grn._id,
      purchaseOrder: grn.purchaseOrder || null,
      vendor: grn.vendor,
      amount: numericAmount,
      date: date || new Date(),
      method: method || "Bank Transfer",
      reference,
      notes,
    });

    const savedPayment = await payment.save();
    const updatedGRN = await syncGRNPayments(
      GoodsReceivedNote,
      SupplierPayment,
      grn._id,
    );

    res.status(201).json({ payment: savedPayment, grn: updatedGRN });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Update a supplier payment
// @route   PUT /api/supplier-payments/:id
// @access  Private
const updateSupplierPayment = async (req, res) => {
  try {
    const { SupplierPayment, GoodsReceivedNote } = getTenantModels(
      req.dbConnection,
    );
    const payment = await SupplierPayment.findById(req.params.id);

    if (!payment || payment.status === "deleted") {
      return res.status(404).json({ message: "Supplier payment not found" });
    }

    const grn = await GoodsReceivedNote.findById(payment.grn);
    if (!grn || grn.status === "deleted") {
      return res.status(404).json({ message: "Linked GRN not found" });
    }

    const { amount, date, method, reference, notes, reason } = req.body;

    if (amount !== undefined) {
      const numericAmount = round2(amount);
      if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
        return res
          .status(400)
          .json({ message: "Payment amount must be greater than 0" });
      }
      const maxAllowed = round2((grn.balanceDue || 0) + (payment.amount || 0));
      if (numericAmount > maxAllowed + 0.01) {
        return res.status(400).json({
          message: `Payment amount (${numericAmount}) exceeds allowed balance (${maxAllowed})`,
        });
      }
      payment.amount = numericAmount;
    }

    if (date !== undefined) payment.date = date;
    if (method !== undefined) payment.method = method;
    if (reference !== undefined) payment.reference = reference;
    if (notes !== undefined) payment.notes = notes;

    if (req.user) {
      payment.editHistory.push({
        editedAt: new Date(),
        editedBy: req.user.name || req.user.email || "User",
        reason: reason || "Updated supplier payment",
      });
    }

    const savedPayment = await payment.save();
    const updatedGRN = await syncGRNPayments(
      GoodsReceivedNote,
      SupplierPayment,
      grn._id,
    );

    res.json({ payment: savedPayment, grn: updatedGRN });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Delete a supplier payment (soft delete)
// @route   DELETE /api/supplier-payments/:id
// @access  Private/Admin
const deleteSupplierPayment = async (req, res) => {
  try {
    const { SupplierPayment, GoodsReceivedNote } = getTenantModels(
      req.dbConnection,
    );
    const payment = await SupplierPayment.findById(req.params.id);

    if (!payment || payment.status === "deleted") {
      return res.status(404).json({ message: "Supplier payment not found" });
    }

    payment.status = "deleted";
    await payment.save();

    const updatedGRN = await syncGRNPayments(
      GoodsReceivedNote,
      SupplierPayment,
      payment.grn,
    );

    res.json({ message: "Supplier payment deleted", grn: updatedGRN });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

module.exports = {
  getSupplierPayments,
  createSupplierPayment,
  updateSupplierPayment,
  deleteSupplierPayment,
};
