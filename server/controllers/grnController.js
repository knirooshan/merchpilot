const { getTenantModels } = require("../models/tenantModels");
const {
  parseStartOfDay,
  parseEndOfDay,
  getTenantTimezone,
} = require("../utils/dateUtils");
const { getSafeTimezone } = require("../services/reportingService");
const { generateGRNNumber } = require("../utils/sequenceUtils");
const { syncPOPaymentsAndGRNs } = require("../utils/supplierPaymentSync");

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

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

function normalizeGRNItems(rawItems = []) {
  return rawItems.map((item) => {
    const orderedQty = Math.max(0, Number(item.orderedQty) || 0);
    const receivedQty = Math.max(0, Number(item.receivedQty) || 0);
    const unitCost = Math.max(0, Number(item.unitCost) || 0);
    const taxRate = Math.max(0, Number(item.taxRate) || 0);
    const lineBase = receivedQty * unitCost;
    const taxAmount = round2((lineBase * taxRate) / 100);
    const total = round2(lineBase + taxAmount);

    return {
      poItemId: item.poItemId || undefined,
      product: item.product || undefined,
      variantId: item.variantId || undefined,
      variantTitle: item.variantTitle || undefined,
      name: item.name || "Item",
      sku: item.sku || "",
      orderedQty,
      receivedQty,
      unitCost,
      taxRate,
      taxAmount,
      total,
    };
  });
}

function computeGRNTotals(items, discount = 0, shippingCost = 0) {
  const subtotal = round2(
    items.reduce(
      (sum, it) => sum + (Number(it.receivedQty) || 0) * (Number(it.unitCost) || 0),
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

/**
 * Recompute receivedQty on every PO item and update PO status
 * from all confirmed GRNs linked to that PO.
 */
async function recalculatePOStatus(PurchaseOrder, GoodsReceivedNote, poId) {
  if (!poId) return null;
  const po = await PurchaseOrder.findById(poId);
  if (!po || po.status === "deleted" || po.status === "cancelled") return null;

  const confirmedGRNs = await GoodsReceivedNote.find({
    purchaseOrder: po._id,
    status: "confirmed",
  }).lean();

  for (const poItem of po.items) {
    poItem.receivedQty = 0;
  }

  for (const grn of confirmedGRNs) {
    for (const grnItem of grn.items || []) {
      const qty = Number(grnItem.receivedQty) || 0;
      if (qty <= 0) continue;

      let matched = null;
      if (grnItem.poItemId) {
        matched = po.items.find(
          (pi) => String(pi._id) === String(grnItem.poItemId),
        );
      }
      if (!matched && grnItem.product) {
        matched = po.items.find(
          (pi) =>
            pi.product &&
            String(pi.product) === String(grnItem.product) &&
            String(pi.variantId || "") === String(grnItem.variantId || ""),
        );
      }
      if (matched) {
        matched.receivedQty = (matched.receivedQty || 0) + qty;
      }
    }
  }

  const hasItems = po.items.length > 0;
  const allReceived =
    hasItems && po.items.every((it) => (it.receivedQty || 0) >= (it.orderedQty || 0));
  const anyReceived =
    hasItems && po.items.some((it) => (it.receivedQty || 0) > 0);

  if (allReceived) {
    po.status = "received";
  } else if (anyReceived) {
    po.status = "partially_received";
  } else if (["partially_received", "received"].includes(po.status)) {
    po.status = "sent";
  }

  await po.save();
  return po;
}

/**
 * Apply (direction = 1) or reverse (direction = -1) product/variant stock
 * and update product.costPrice when receiving goods.
 */
async function applyInventoryForGRN(Product, grn, direction = 1) {
  for (const item of grn.items || []) {
    const qty = Number(item.receivedQty) || 0;
    if (!item.product || qty <= 0) continue;

    const product = await Product.findById(item.product);
    if (!product) continue;

    if (item.variantId && Array.isArray(product.variants) && product.variants.length > 0) {
      const variant = product.variants.id(item.variantId);
      if (variant) {
        variant.stockQuantity = Math.max(
          0,
          (Number(variant.stockQuantity) || 0) + direction * qty,
        );
        product.stockQuantity = product.variants.reduce(
          (sum, v) => sum + (Number(v.stockQuantity) || 0),
          0,
        );
      } else {
        product.stockQuantity = Math.max(
          0,
          (Number(product.stockQuantity) || 0) + direction * qty,
        );
      }
    } else {
      product.stockQuantity = Math.max(
        0,
        (Number(product.stockQuantity) || 0) + direction * qty,
      );
    }

    if (direction > 0 && Number(item.unitCost) > 0) {
      product.costPrice = Number(item.unitCost);
    }

    await product.save();
  }
}

// @desc    Get all GRNs (paginated, filterable, with payable summary)
// @route   GET /api/grns
// @access  Private
const getGRNs = async (req, res) => {
  try {
    const { GoodsReceivedNote, Vendor, PurchaseOrder } = getTenantModels(
      req.dbConnection,
    );
    const {
      search,
      status,
      paymentStatus,
      vendor,
      purchaseOrder,
      startDate,
      endDate,
      overdueOnly,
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
      const [matchingVendors, matchingPOs] = await Promise.all([
        Vendor.find({
          $or: [
            { name: searchRegex },
            { email: searchRegex },
            { contactPerson: searchRegex },
          ],
        }).select("_id"),
        PurchaseOrder.find({ poNumber: searchRegex }).select("_id"),
      ]);

      filter.$or = [
        { grnNumber: searchRegex },
        { supplierInvoiceNumber: searchRegex },
        { notes: searchRegex },
        { vendor: { $in: matchingVendors.map((v) => v._id) } },
        { purchaseOrder: { $in: matchingPOs.map((p) => p._id) } },
        { "vendorInfo.name": searchRegex },
      ];
    }

    if (status && status !== "all") {
      filter.status = status;
    }

    if (paymentStatus && paymentStatus !== "all") {
      filter.paymentStatus = paymentStatus;
    }

    if (vendor && vendor !== "all") {
      filter.vendor = vendor;
    }

    if (purchaseOrder && purchaseOrder !== "all") {
      filter.purchaseOrder = purchaseOrder;
    }

    if (startDate || endDate) {
      const timezone = getSafeTimezone(await getTenantTimezone(req.dbConnection));
      filter.receivedDate = {};
      if (startDate)
        filter.receivedDate.$gte = parseStartOfDay(startDate, timezone);
      if (endDate) filter.receivedDate.$lte = parseEndOfDay(endDate, timezone);
    }

    if (overdueOnly === "true") {
      filter.status = "confirmed";
      filter.balanceDue = { $gt: 0 };
      filter.dueDate = { $lt: new Date() };
    }

    const now = new Date();
    const summaryAgg = await GoodsReceivedNote.aggregate([
      { $match: { status: "confirmed" } },
      {
        $group: {
          _id: null,
          totalBilled: { $sum: { $ifNull: ["$total", 0] } },
          totalPaid: { $sum: { $ifNull: ["$amountPaid", 0] } },
          totalOutstanding: { $sum: { $ifNull: ["$balanceDue", 0] } },
          overdueCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $gt: [{ $ifNull: ["$balanceDue", 0] }, 0] },
                    { $ne: [{ $ifNull: ["$dueDate", null] }, null] },
                    { $lt: ["$dueDate", now] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);
    const summary = summaryAgg[0] || {
      totalBilled: 0,
      totalPaid: 0,
      totalOutstanding: 0,
      overdueCount: 0,
    };

    if (!isPaginated) {
      const grns = await GoodsReceivedNote.find(filter)
        .populate("vendor", "name email phone address contactPerson")
        .populate("purchaseOrder", "poNumber status")
        .sort({ createdAt: -1 });
      return res.json(grns);
    }

    const currentPage = Math.max(1, Number(page || pageNumber) || 1);
    const perPage = Math.max(1, Number(limit || pageSize) || 15);

    const total = await GoodsReceivedNote.countDocuments(filter);
    const grns = await GoodsReceivedNote.find(filter)
      .populate("vendor", "name email phone address contactPerson")
      .populate("purchaseOrder", "poNumber status")
      .sort({ createdAt: -1 })
      .limit(perPage)
      .skip((currentPage - 1) * perPage);

    res.json({
      data: grns,
      summary,
      total,
      page: currentPage,
      pages: Math.ceil(total / perPage) || 1,
      limit: perPage,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get single GRN with active supplier payments
// @route   GET /api/grns/:id
// @access  Private
const getGRNById = async (req, res) => {
  try {
    const { GoodsReceivedNote, SupplierPayment } = getTenantModels(
      req.dbConnection,
    );
    const grn = await GoodsReceivedNote.findById(req.params.id)
      .populate("vendor")
      .populate("purchaseOrder", "poNumber poDate status items")
      .populate("items.product");

    if (!grn || grn.status === "deleted") {
      return res.status(404).json({ message: "GRN not found" });
    }

    const payments = await SupplierPayment.find({
      grn: grn._id,
      status: "active",
    })
      .sort({ date: -1, createdAt: -1 })
      .lean();

    res.json({
      ...grn.toObject(),
      payments,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Create a new GRN (optionally linked to a PO, optionally confirmed immediately)
// @route   POST /api/grns
// @access  Private
const createGRN = async (req, res) => {
  try {
    const {
      GoodsReceivedNote,
      PurchaseOrder,
      Vendor,
      Product,
      Counter,
      Settings,
    } = getTenantModels(req.dbConnection);

    const {
      purchaseOrder,
      vendor,
      receivedDate,
      dueDate,
      supplierInvoiceNumber,
      items,
      discount = 0,
      shippingCost = 0,
      notes,
      currency,
      confirmNow = false,
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res
        .status(400)
        .json({ message: "At least one received item is required" });
    }

    let poDoc = null;
    let resolvedVendorId = vendor;
    if (purchaseOrder) {
      poDoc = await PurchaseOrder.findById(purchaseOrder);
      if (!poDoc || poDoc.status === "deleted") {
        return res.status(404).json({ message: "Purchase Order not found" });
      }
      if (poDoc.status === "cancelled") {
        return res.status(400).json({
          message: "Cannot create a GRN for a cancelled Purchase Order",
        });
      }
      if (!resolvedVendorId) {
        resolvedVendorId = poDoc.vendor;
      }
    }

    if (!resolvedVendorId) {
      return res.status(400).json({ message: "Vendor is required" });
    }

    const vendorDoc = await Vendor.findById(resolvedVendorId);
    if (!vendorDoc) {
      return res.status(404).json({ message: "Vendor not found" });
    }

    const normalizedItems = normalizeGRNItems(items);
    const hasPositiveQty = normalizedItems.some((it) => it.receivedQty > 0);
    if (!hasPositiveQty) {
      return res.status(400).json({
        message: "At least one item must have received quantity greater than 0",
      });
    }

    const totals = computeGRNTotals(normalizedItems, discount, shippingCost);

    const [timezone, settings] = await Promise.all([
      getTenantTimezone(req.dbConnection),
      Settings.findOne().select("currency").lean(),
    ]);

    const grnNumber = await generateGRNNumber(
      Counter,
      GoodsReceivedNote,
      receivedDate,
      getSafeTimezone(timezone),
    );

    const grn = new GoodsReceivedNote({
      grnNumber,
      purchaseOrder: poDoc ? poDoc._id : null,
      vendor: vendorDoc._id,
      vendorInfo: buildVendorInfo(vendorDoc),
      receivedDate: receivedDate || new Date(),
      dueDate: dueDate || undefined,
      supplierInvoiceNumber: supplierInvoiceNumber || "",
      items: normalizedItems,
      ...totals,
      status: "draft",
      inventoryApplied: false,
      notes,
      currency: currency?.code
        ? currency
        : poDoc?.currency?.code
          ? poDoc.currency
          : settings?.currency?.code
            ? settings.currency
            : undefined,
    });

    await grn.save();

    if (confirmNow === true) {
      await applyInventoryForGRN(Product, grn, 1);
      grn.status = "confirmed";
      grn.inventoryApplied = true;
      await grn.save();
      if (grn.purchaseOrder) {
        await recalculatePOStatus(
          PurchaseOrder,
          GoodsReceivedNote,
          grn.purchaseOrder,
        );
        await syncPOPaymentsAndGRNs(
          {
            PurchaseOrder,
            GoodsReceivedNote,
            SupplierPayment: getTenantModels(req.dbConnection).SupplierPayment,
          },
          grn.purchaseOrder,
        );
        const refreshed = await GoodsReceivedNote.findById(grn._id);
        return res.status(201).json(refreshed || grn);
      }
    }

    res.status(201).json(grn);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Update a GRN (full edit for draft; metadata only for confirmed)
// @route   PUT /api/grns/:id
// @access  Private
const updateGRN = async (req, res) => {
  try {
    const { GoodsReceivedNote, Vendor } = getTenantModels(req.dbConnection);
    const grn = await GoodsReceivedNote.findById(req.params.id);

    if (!grn || grn.status === "deleted") {
      return res.status(404).json({ message: "GRN not found" });
    }

    if (grn.status === "cancelled") {
      return res
        .status(400)
        .json({ message: "Cannot update a cancelled GRN" });
    }

    const {
      vendor,
      receivedDate,
      dueDate,
      supplierInvoiceNumber,
      items,
      discount,
      shippingCost,
      notes,
      currency,
      reason,
    } = req.body;

    if (grn.status === "confirmed") {
      if (supplierInvoiceNumber !== undefined)
        grn.supplierInvoiceNumber = supplierInvoiceNumber;
      if (dueDate !== undefined) grn.dueDate = dueDate || undefined;
      if (notes !== undefined) grn.notes = notes;
    } else {
      // Draft GRN: allow full editing
      if (vendor && String(vendor) !== String(grn.vendor)) {
        const vendorDoc = await Vendor.findById(vendor);
        if (!vendorDoc) {
          return res.status(404).json({ message: "Vendor not found" });
        }
        grn.vendor = vendorDoc._id;
        grn.vendorInfo = buildVendorInfo(vendorDoc);
      }
      if (receivedDate !== undefined) grn.receivedDate = receivedDate;
      if (dueDate !== undefined) grn.dueDate = dueDate || undefined;
      if (supplierInvoiceNumber !== undefined)
        grn.supplierInvoiceNumber = supplierInvoiceNumber;
      if (notes !== undefined) grn.notes = notes;
      if (currency !== undefined) {
        grn.currency = currency?.code ? currency : undefined;
      }

      if (Array.isArray(items)) {
        if (items.length === 0) {
          return res
            .status(400)
            .json({ message: "At least one item is required" });
        }
        const normalizedItems = normalizeGRNItems(items);
        const totals = computeGRNTotals(
          normalizedItems,
          discount !== undefined ? discount : grn.discount,
          shippingCost !== undefined ? shippingCost : grn.shippingCost,
        );
        grn.items = normalizedItems;
        grn.subtotal = totals.subtotal;
        grn.tax = totals.tax;
        grn.discount = totals.discount;
        grn.shippingCost = totals.shippingCost;
        grn.total = totals.total;
      } else if (discount !== undefined || shippingCost !== undefined) {
        const totals = computeGRNTotals(
          grn.items,
          discount !== undefined ? discount : grn.discount,
          shippingCost !== undefined ? shippingCost : grn.shippingCost,
        );
        grn.subtotal = totals.subtotal;
        grn.tax = totals.tax;
        grn.discount = totals.discount;
        grn.shippingCost = totals.shippingCost;
        grn.total = totals.total;
      }
    }

    if (req.user) {
      grn.editHistory.push({
        editedAt: new Date(),
        editedBy: req.user.name || req.user.email || "User",
        reason: reason || "Updated GRN",
      });
    }

    const updatedGRN = await grn.save();
    res.json(updatedGRN);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Confirm a draft GRN (applies inventory & cost price, updates PO)
// @route   POST /api/grns/:id/confirm
// @access  Private
const confirmGRN = async (req, res) => {
  try {
    const models = getTenantModels(req.dbConnection);
    const { GoodsReceivedNote, PurchaseOrder, Product } = models;
    const grn = await GoodsReceivedNote.findById(req.params.id);

    if (!grn || grn.status === "deleted") {
      return res.status(404).json({ message: "GRN not found" });
    }
    if (grn.status === "confirmed" || grn.inventoryApplied) {
      return res.status(400).json({ message: "GRN is already confirmed" });
    }
    if (grn.status === "cancelled") {
      return res
        .status(400)
        .json({ message: "Cancelled GRN cannot be confirmed" });
    }

    await applyInventoryForGRN(Product, grn, 1);
    grn.status = "confirmed";
    grn.inventoryApplied = true;
    await grn.save();

    if (grn.purchaseOrder) {
      await recalculatePOStatus(
        PurchaseOrder,
        GoodsReceivedNote,
        grn.purchaseOrder,
      );
      await syncPOPaymentsAndGRNs(models, grn.purchaseOrder);
      const refreshed = await GoodsReceivedNote.findById(grn._id);
      return res.json(refreshed || grn);
    }

    res.json(grn);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Cancel a GRN (reverses stock if applied; blocked if direct GRN payments exist)
// @route   POST /api/grns/:id/cancel
// @access  Private
const cancelGRN = async (req, res) => {
  try {
    const models = getTenantModels(req.dbConnection);
    const { GoodsReceivedNote, PurchaseOrder, Product, SupplierPayment } =
      models;
    const grn = await GoodsReceivedNote.findById(req.params.id);

    if (!grn || grn.status === "deleted") {
      return res.status(404).json({ message: "GRN not found" });
    }
    if (grn.status === "cancelled") {
      return res.status(400).json({ message: "GRN is already cancelled" });
    }

    const directPaymentsCount = await SupplierPayment.countDocuments({
      grn: grn._id,
      status: "active",
    });

    if (directPaymentsCount > 0) {
      return res.status(400).json({
        message:
          "Cannot cancel a GRN with direct supplier payments. Delete the payments first.",
      });
    }

    if (grn.inventoryApplied) {
      await applyInventoryForGRN(Product, grn, -1);
      grn.inventoryApplied = false;
    }

    grn.advanceApplied = 0;
    grn.amountPaid = 0;
    grn.payments = [];
    grn.status = "cancelled";
    await grn.save();

    if (grn.purchaseOrder) {
      await recalculatePOStatus(
        PurchaseOrder,
        GoodsReceivedNote,
        grn.purchaseOrder,
      );
      await syncPOPaymentsAndGRNs(models, grn.purchaseOrder);
    }

    res.json(grn);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// @desc    Delete a GRN (soft delete; draft or cancelled without payments only)
// @route   DELETE /api/grns/:id
// @access  Private/Admin
const deleteGRN = async (req, res) => {
  try {
    const { GoodsReceivedNote, SupplierPayment } = getTenantModels(
      req.dbConnection,
    );
    const grn = await GoodsReceivedNote.findById(req.params.id);

    if (!grn || grn.status === "deleted") {
      return res.status(404).json({ message: "GRN not found" });
    }

    if (grn.status === "confirmed") {
      return res.status(400).json({
        message:
          "Cannot delete a confirmed GRN directly. Cancel the GRN first to reverse inventory.",
      });
    }

    const activePaymentsCount = await SupplierPayment.countDocuments({
      grn: grn._id,
      status: "active",
    });
    if (activePaymentsCount > 0) {
      return res.status(400).json({
        message:
          "Cannot delete a GRN with active supplier payments. Delete payments first.",
      });
    }

    grn.status = "deleted";
    await grn.save();
    res.json({ message: "GRN deleted successfully" });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

module.exports = {
  getGRNs,
  getGRNById,
  createGRN,
  updateGRN,
  confirmGRN,
  cancelGRN,
  deleteGRN,
};
