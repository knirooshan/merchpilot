const { getTenantModels } = require("../models/tenantModels");
const {
  parseStartOfDay,
  parseEndOfDay,
  getTenantTimezone,
} = require("../utils/dateUtils");
const { getSafeTimezone } = require("../services/reportingService");
const {
  syncPOPaymentsAndGRNs,
  syncGRNPayments,
} = require("../utils/supplierPaymentSync");

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// @desc    Get all supplier payments (paginated & filterable)
// @route   GET /api/supplier-payments
// @access  Private
const getSupplierPayments = async (req, res) => {
  try {
    const { SupplierPayment, Vendor, GoodsReceivedNote, PurchaseOrder } =
      getTenantModels(req.dbConnection);
    const {
      search,
      vendor,
      grn,
      purchaseOrder,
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
      const [matchingVendors, matchingGRNs, matchingPOs] = await Promise.all([
        Vendor.find({ name: searchRegex }).select("_id"),
        GoodsReceivedNote.find({
          $or: [{ grnNumber: searchRegex }, { supplierInvoiceNumber: searchRegex }],
        }).select("_id"),
        PurchaseOrder.find({ poNumber: searchRegex }).select("_id"),
      ]);

      filter.$or = [
        { reference: searchRegex },
        { notes: searchRegex },
        { vendor: { $in: matchingVendors.map((v) => v._id) } },
        { grn: { $in: matchingGRNs.map((g) => g._id) } },
        { purchaseOrder: { $in: matchingPOs.map((p) => p._id) } },
      ];
    }

    if (vendor && vendor !== "all") filter.vendor = vendor;
    if (grn && grn !== "all") filter.grn = grn;
    if (purchaseOrder && purchaseOrder !== "all")
      filter.purchaseOrder = purchaseOrder;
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
        .populate("purchaseOrder", "poNumber total balanceDue")
        .sort({ date: -1, createdAt: -1 });
      return res.json(payments);
    }

    const currentPage = Math.max(1, Number(page || pageNumber) || 1);
    const perPage = Math.max(1, Number(limit || pageSize) || 15);

    const total = await SupplierPayment.countDocuments(filter);
    const payments = await SupplierPayment.find(filter)
      .populate("vendor", "name email")
      .populate("grn", "grnNumber supplierInvoiceNumber total balanceDue")
      .populate("purchaseOrder", "poNumber total balanceDue")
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

// @desc    Record a supplier payment against a confirmed GRN or a Purchase Order (advance/full)
// @route   POST /api/supplier-payments
// @access  Private
const createSupplierPayment = async (req, res) => {
  try {
    const models = getTenantModels(req.dbConnection);
    const { SupplierPayment, GoodsReceivedNote, PurchaseOrder } = models;
    const {
      grnId,
      purchaseOrderId,
      amount,
      date,
      method,
      reference,
      notes,
    } = req.body;

    if (!grnId && !purchaseOrderId) {
      return res.status(400).json({
        message: "Either GRN ID or Purchase Order ID is required",
      });
    }

    const numericAmount = round2(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return res
        .status(400)
        .json({ message: "Payment amount must be greater than 0" });
    }

    if (grnId) {
      const grn = await GoodsReceivedNote.findById(grnId);
      if (!grn || grn.status === "deleted") {
        return res.status(404).json({ message: "GRN not found" });
      }
      if (grn.status !== "confirmed") {
        return res.status(400).json({
          message: "Payments can only be recorded against confirmed GRNs",
        });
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
      const updatedGRN = await syncGRNPayments(models, grn._id);
      const updatedPO = grn.purchaseOrder
        ? await PurchaseOrder.findById(grn.purchaseOrder)
        : null;

      return res
        .status(201)
        .json({ payment: savedPayment, grn: updatedGRN, purchaseOrder: updatedPO });
    }

    // PO-level advance / partial / full payment before stock is received
    const po = await PurchaseOrder.findById(purchaseOrderId);
    if (!po || po.status === "deleted") {
      return res.status(404).json({ message: "Purchase Order not found" });
    }
    if (po.status === "cancelled") {
      return res.status(400).json({
        message: "Cannot record a payment against a cancelled Purchase Order",
      });
    }

    const poBalanceDue = round2(
      po.balanceDue !== undefined
        ? po.balanceDue
        : (po.total || 0) - (po.amountPaid || 0),
    );
    if (numericAmount > poBalanceDue + 0.01) {
      return res.status(400).json({
        message: `Payment amount (${numericAmount}) exceeds Purchase Order balance due (${poBalanceDue})`,
      });
    }

    const payment = new SupplierPayment({
      grn: null,
      purchaseOrder: po._id,
      vendor: po.vendor,
      amount: numericAmount,
      date: date || new Date(),
      method: method || "Bank Transfer",
      reference,
      notes,
    });

    const savedPayment = await payment.save();
    const { po: updatedPO } = await syncPOPaymentsAndGRNs(models, po._id);

    res.status(201).json({ payment: savedPayment, purchaseOrder: updatedPO });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Update a supplier payment (GRN or PO)
// @route   PUT /api/supplier-payments/:id
// @access  Private
const updateSupplierPayment = async (req, res) => {
  try {
    const models = getTenantModels(req.dbConnection);
    const { SupplierPayment, GoodsReceivedNote, PurchaseOrder } = models;
    const payment = await SupplierPayment.findById(req.params.id);

    if (!payment || payment.status === "deleted") {
      return res.status(404).json({ message: "Supplier payment not found" });
    }

    const { amount, date, method, reference, notes, reason } = req.body;

    if (payment.grn) {
      const grn = await GoodsReceivedNote.findById(payment.grn);
      if (!grn || grn.status === "deleted") {
        return res.status(404).json({ message: "Linked GRN not found" });
      }
      if (amount !== undefined) {
        const numericAmount = round2(amount);
        if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
          return res
            .status(400)
            .json({ message: "Payment amount must be greater than 0" });
        }
        const currentBalance =
          grn.balanceDue !== undefined
            ? grn.balanceDue
            : Math.max(0, round2((grn.total || 0) - (grn.amountPaid || 0)));
        const maxAllowed = round2(currentBalance + (payment.amount || 0));
        if (numericAmount > maxAllowed + 0.01) {
          return res.status(400).json({
            message: `Payment amount (${numericAmount}) exceeds allowed balance (${maxAllowed})`,
          });
        }
        payment.amount = numericAmount;
      }
    } else if (payment.purchaseOrder) {
      const po = await PurchaseOrder.findById(payment.purchaseOrder);
      if (!po || po.status === "deleted") {
        return res
          .status(404)
          .json({ message: "Linked Purchase Order not found" });
      }
      if (amount !== undefined) {
        const numericAmount = round2(amount);
        if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
          return res
            .status(400)
            .json({ message: "Payment amount must be greater than 0" });
        }
        const currentBalance =
          po.balanceDue !== undefined
            ? po.balanceDue
            : Math.max(0, round2((po.total || 0) - (po.amountPaid || 0)));
        const maxAllowed = round2(currentBalance + (payment.amount || 0));
        if (numericAmount > maxAllowed + 0.01) {
          return res.status(400).json({
            message: `Payment amount (${numericAmount}) exceeds allowed Purchase Order balance (${maxAllowed})`,
          });
        }
        payment.amount = numericAmount;
      }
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
    let updatedGRN = null;
    let updatedPO = null;

    if (payment.grn) {
      updatedGRN = await syncGRNPayments(models, payment.grn);
      if (payment.purchaseOrder) {
        updatedPO = await PurchaseOrder.findById(payment.purchaseOrder);
      }
    } else if (payment.purchaseOrder) {
      const synced = await syncPOPaymentsAndGRNs(models, payment.purchaseOrder);
      updatedPO = synced.po;
    }

    res.json({ payment: savedPayment, grn: updatedGRN, purchaseOrder: updatedPO });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Delete a supplier payment (soft delete)
// @route   DELETE /api/supplier-payments/:id
// @access  Private/Admin
const deleteSupplierPayment = async (req, res) => {
  try {
    const models = getTenantModels(req.dbConnection);
    const { SupplierPayment, PurchaseOrder } = models;
    const payment = await SupplierPayment.findById(req.params.id);

    if (!payment || payment.status === "deleted") {
      return res.status(404).json({ message: "Supplier payment not found" });
    }

    payment.status = "deleted";
    await payment.save();

    let updatedGRN = null;
    let updatedPO = null;

    if (payment.grn) {
      updatedGRN = await syncGRNPayments(models, payment.grn);
      if (payment.purchaseOrder) {
        updatedPO = await PurchaseOrder.findById(payment.purchaseOrder);
      }
    } else if (payment.purchaseOrder) {
      const synced = await syncPOPaymentsAndGRNs(models, payment.purchaseOrder);
      updatedPO = synced.po;
    }

    res.json({
      message: "Supplier payment deleted",
      grn: updatedGRN,
      purchaseOrder: updatedPO,
    });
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
