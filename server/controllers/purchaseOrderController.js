const { getTenantModels } = require("../models/tenantModels");
const {
  parseStartOfDay,
  parseEndOfDay,
  getTenantTimezone,
} = require("../utils/dateUtils");
const { getSafeTimezone } = require("../services/reportingService");
const { generatePONumber } = require("../utils/sequenceUtils");

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function withComputedPaymentFields(doc) {
  if (!doc) return doc;
  const obj = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  const total = round2(obj.total || 0);
  const amountPaid = round2(obj.amountPaid || 0);
  let balanceDue = Math.max(0, round2(total - amountPaid));
  let paymentStatus = "unpaid";
  if (balanceDue <= 0.005) {
    balanceDue = 0;
    paymentStatus = total > 0 ? "paid" : "unpaid";
  } else if (amountPaid > 0) {
    paymentStatus = "partially_paid";
  }
  return {
    ...obj,
    total,
    amountPaid,
    balanceDue,
    paymentStatus,
  };
}

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function buildVendorInfo(vendorDoc) {
  if (!vendorDoc) return {};
  return {
    name: vendorDoc.name || "",
    email: vendorDoc.email || "",
    phone: vendorDoc.phone || "",
    address: vendorDoc.address || "",
    contactPerson: vendorDoc.contactPerson || "",
  };
}

function normalizePOItems(rawItems = [], existingItems = []) {
  const existingMap = new Map(
    existingItems.map((it) => [String(it._id), it.receivedQty || 0]),
  );

  return rawItems.map((item) => {
    const orderedQty = Math.max(0, Number(item.orderedQty) || 0);
    const unitCost = Math.max(0, Number(item.unitCost) || 0);
    const taxRate = Math.max(0, Number(item.taxRate) || 0);
    const lineBase = orderedQty * unitCost;
    const taxAmount = round2((lineBase * taxRate) / 100);
    const total = round2(lineBase + taxAmount);

    const normalized = {
      product: item.product || undefined,
      variantId: item.variantId || undefined,
      variantTitle: item.variantTitle || undefined,
      name: item.name || "Item",
      sku: item.sku || "",
      description: item.description || "",
      orderedQty,
      receivedQty:
        item._id && existingMap.has(String(item._id))
          ? existingMap.get(String(item._id))
          : Math.max(0, Number(item.receivedQty) || 0),
      unitCost,
      taxRate,
      taxAmount,
      total,
    };

    if (item._id) {
      normalized._id = item._id;
    }

    return normalized;
  });
}

function computePOTotals(items, discount = 0, shippingCost = 0) {
  const subtotal = round2(
    items.reduce(
      (sum, it) => sum + (Number(it.orderedQty) || 0) * (Number(it.unitCost) || 0),
      0,
    ),
  );
  const tax = round2(
    items.reduce((sum, it) => sum + (Number(it.taxAmount) || 0), 0),
  );
  const disc = Math.max(0, round2(discount));
  const ship = Math.max(0, round2(shippingCost));
  const total = Math.max(0, round2(subtotal + tax + ship - disc));
  return { subtotal, tax, discount: disc, shippingCost: ship, total };
}

// @desc    Get all purchase orders (paginated & filterable)
// @route   GET /api/purchase-orders
// @access  Private
const getPurchaseOrders = async (req, res) => {
  try {
    const { PurchaseOrder, Vendor } = getTenantModels(req.dbConnection);
    const {
      search,
      status,
      vendor,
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

    const filter = { status: { $ne: "deleted" } };

    if (search && search.trim()) {
      const searchRegex = {
        $regex: escapeRegex(search.trim()),
        $options: "i",
      };
      const matchingVendors = await Vendor.find({
        $or: [
          { name: searchRegex },
          { email: searchRegex },
          { contactPerson: searchRegex },
        ],
      }).select("_id");
      const matchingVendorIds = matchingVendors.map((v) => v._id);

      filter.$or = [
        { poNumber: searchRegex },
        { reference: searchRegex },
        { notes: searchRegex },
        { vendor: { $in: matchingVendorIds } },
        { "vendorInfo.name": searchRegex },
      ];
    }

    if (status && status !== "all") {
      if (status.includes(",")) {
        filter.status = { $in: status.split(",").map((s) => s.trim()) };
      } else {
        filter.status = status;
      }
    }

    if (vendor && vendor !== "all") {
      filter.vendor = vendor;
    }

    if (startDate || endDate) {
      const timezone = getSafeTimezone(await getTenantTimezone(req.dbConnection));
      filter.poDate = {};
      if (startDate) filter.poDate.$gte = parseStartOfDay(startDate, timezone);
      if (endDate) filter.poDate.$lte = parseEndOfDay(endDate, timezone);
    }

    if (!isPaginated) {
      const pos = await PurchaseOrder.find(filter)
        .populate("vendor", "name email phone address contactPerson")
        .sort({ createdAt: -1 });
      return res.json(pos.map(withComputedPaymentFields));
    }

    const currentPage = Math.max(1, Number(page || pageNumber) || 1);
    const perPage = Math.max(1, Number(limit || pageSize) || 15);

    const total = await PurchaseOrder.countDocuments(filter);
    const pos = await PurchaseOrder.find(filter)
      .populate("vendor", "name email phone address contactPerson")
      .sort({ createdAt: -1 })
      .limit(perPage)
      .skip((currentPage - 1) * perPage);

    res.json({
      data: pos.map(withComputedPaymentFields),
      total,
      page: currentPage,
      pages: Math.ceil(total / perPage) || 1,
      limit: perPage,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get single purchase order with linked GRNs and supplier payments
// @route   GET /api/purchase-orders/:id
// @access  Private
const getPurchaseOrderById = async (req, res) => {
  try {
    const { PurchaseOrder, GoodsReceivedNote, SupplierPayment } =
      getTenantModels(req.dbConnection);
    const po = await PurchaseOrder.findById(req.params.id)
      .populate("vendor")
      .populate("items.product");

    if (!po || po.status === "deleted") {
      return res.status(404).json({ message: "Purchase Order not found" });
    }

    const [grns, payments] = await Promise.all([
      GoodsReceivedNote.find({
        purchaseOrder: po._id,
        status: { $ne: "deleted" },
      })
        .select(
          "grnNumber receivedDate dueDate supplierInvoiceNumber total advanceApplied amountPaid balanceDue paymentStatus status createdAt",
        )
        .sort({ createdAt: -1 })
        .lean(),
      SupplierPayment.find({
        purchaseOrder: po._id,
        status: "active",
      })
        .populate("grn", "grnNumber")
        .sort({ date: -1, createdAt: -1 })
        .lean(),
    ]);

    res.json({
      ...withComputedPaymentFields(po),
      grns: grns.map(withComputedPaymentFields),
      payments,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Create a new purchase order
// @route   POST /api/purchase-orders
// @access  Private
const createPurchaseOrder = async (req, res) => {
  try {
    const { PurchaseOrder, Vendor, Counter, Settings } = getTenantModels(
      req.dbConnection,
    );
    const {
      vendor,
      poDate,
      expectedDate,
      reference,
      items,
      discount = 0,
      shippingCost = 0,
      status = "draft",
      notes,
      terms,
      currency,
    } = req.body;

    if (!vendor) {
      return res.status(400).json({ message: "Vendor is required" });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res
        .status(400)
        .json({ message: "At least one line item is required" });
    }

    const vendorDoc = await Vendor.findById(vendor);
    if (!vendorDoc) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const allowedInitialStatuses = ["draft", "sent"];
    const safeStatus = allowedInitialStatuses.includes(status) ? status : "draft";

    const normalizedItems = normalizePOItems(items);
    const totals = computePOTotals(normalizedItems, discount, shippingCost);

    const [timezone, settings] = await Promise.all([
      getTenantTimezone(req.dbConnection),
      Settings.findOne().select("currency").lean(),
    ]);

    const poNumber = await generatePONumber(
      Counter,
      PurchaseOrder,
      poDate,
      getSafeTimezone(timezone),
    );

    const po = new PurchaseOrder({
      poNumber,
      vendor: vendorDoc._id,
      vendorInfo: buildVendorInfo(vendorDoc),
      poDate: poDate || new Date(),
      expectedDate: expectedDate || undefined,
      reference,
      items: normalizedItems,
      ...totals,
      status: safeStatus,
      notes,
      terms,
      currency: currency?.code
        ? currency
        : settings?.currency?.code
          ? settings.currency
          : undefined,
    });

    const createdPO = await po.save();
    res.status(201).json(createdPO);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Update a purchase order
// @route   PUT /api/purchase-orders/:id
// @access  Private
const updatePurchaseOrder = async (req, res) => {
  try {
    const { PurchaseOrder, Vendor, GoodsReceivedNote, SupplierPayment } =
      getTenantModels(req.dbConnection);
    const po = await PurchaseOrder.findById(req.params.id);

    if (!po || po.status === "deleted") {
      return res.status(404).json({ message: "Purchase Order not found" });
    }

    const {
      vendor,
      poDate,
      expectedDate,
      reference,
      items,
      discount,
      shippingCost,
      status,
      notes,
      terms,
      currency,
      reason,
    } = req.body;

    const isItemEdit = Array.isArray(items);
    if (
      isItemEdit &&
      !["draft", "sent"].includes(po.status)
    ) {
      return res.status(400).json({
        message:
          "Cannot edit line items once goods have been received or PO is cancelled",
      });
    }

    if (status && status !== po.status) {
      if (status === "cancelled") {
        const [confirmedGRNs, activePayments] = await Promise.all([
          GoodsReceivedNote.countDocuments({
            purchaseOrder: po._id,
            status: "confirmed",
          }),
          SupplierPayment.countDocuments({
            purchaseOrder: po._id,
            status: "active",
          }),
        ]);
        if (confirmedGRNs > 0) {
          return res.status(400).json({
            message:
              "Cannot cancel a Purchase Order that has confirmed GRNs. Cancel the GRNs first.",
          });
        }
        if ((po.amountPaid || 0) > 0 || activePayments > 0) {
          return res.status(400).json({
            message:
              "Cannot cancel a Purchase Order with recorded supplier payments. Delete the payments first.",
          });
        }
        po.status = "cancelled";
      } else if (["draft", "sent"].includes(status) && ["draft", "sent", "cancelled"].includes(po.status)) {
        po.status = status;
      }
    }

    if (vendor && String(vendor) !== String(po.vendor)) {
      const vendorDoc = await Vendor.findById(vendor);
      if (!vendorDoc) {
        return res.status(404).json({ message: "Vendor not found" });
      }
      po.vendor = vendorDoc._id;
      po.vendorInfo = buildVendorInfo(vendorDoc);
    }

    if (poDate !== undefined) po.poDate = poDate;
    if (expectedDate !== undefined) po.expectedDate = expectedDate || undefined;
    if (reference !== undefined) po.reference = reference;
    if (notes !== undefined) po.notes = notes;
    if (terms !== undefined) po.terms = terms;
    if (currency !== undefined) {
      po.currency = currency?.code ? currency : undefined;
    }

    if (isItemEdit) {
      if (items.length === 0) {
        return res
          .status(400)
          .json({ message: "At least one line item is required" });
      }
      const normalizedItems = normalizePOItems(items, po.items);
      const totals = computePOTotals(
        normalizedItems,
        discount !== undefined ? discount : po.discount,
        shippingCost !== undefined ? shippingCost : po.shippingCost,
      );
      po.items = normalizedItems;
      po.subtotal = totals.subtotal;
      po.tax = totals.tax;
      po.discount = totals.discount;
      po.shippingCost = totals.shippingCost;
      po.total = totals.total;
    } else if (discount !== undefined || shippingCost !== undefined) {
      const totals = computePOTotals(
        po.items,
        discount !== undefined ? discount : po.discount,
        shippingCost !== undefined ? shippingCost : po.shippingCost,
      );
      po.subtotal = totals.subtotal;
      po.tax = totals.tax;
      po.discount = totals.discount;
      po.shippingCost = totals.shippingCost;
      po.total = totals.total;
    }

    if (req.user) {
      po.editHistory.push({
        editedAt: new Date(),
        editedBy: req.user.name || req.user.email || "User",
        reason: reason || "Updated Purchase Order",
      });
    }

    const updatedPO = await po.save();
    res.json(updatedPO);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Delete purchase order (soft delete)
// @route   DELETE /api/purchase-orders/:id
// @access  Private/Admin
const deletePurchaseOrder = async (req, res) => {
  try {
    const { PurchaseOrder, GoodsReceivedNote, SupplierPayment } =
      getTenantModels(req.dbConnection);
    const po = await PurchaseOrder.findById(req.params.id);

    if (!po || po.status === "deleted") {
      return res.status(404).json({ message: "Purchase Order not found" });
    }

    const [activeGRNCount, activePaymentCount] = await Promise.all([
      GoodsReceivedNote.countDocuments({
        purchaseOrder: po._id,
        status: { $nin: ["deleted", "cancelled"] },
      }),
      SupplierPayment.countDocuments({
        purchaseOrder: po._id,
        status: "active",
      }),
    ]);

    if (activeGRNCount > 0) {
      return res.status(400).json({
        message:
          "Cannot delete a Purchase Order with active or draft GRNs. Delete or cancel linked GRNs first.",
      });
    }

    if ((po.amountPaid || 0) > 0 || activePaymentCount > 0) {
      return res.status(400).json({
        message:
          "Cannot delete a Purchase Order with active supplier payments. Delete the payments first.",
      });
    }

    po.status = "deleted";
    await po.save();
    res.json({ message: "Purchase Order deleted successfully" });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

module.exports = {
  getPurchaseOrders,
  getPurchaseOrderById,
  createPurchaseOrder,
  updatePurchaseOrder,
  deletePurchaseOrder,
};
