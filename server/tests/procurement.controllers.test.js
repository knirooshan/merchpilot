const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function matchesCondition(val, cond) {
  if (cond === null || cond === undefined) {
    return val === null || val === undefined;
  }
  if (
    typeof cond === "object" &&
    !(cond instanceof RegExp) &&
    !(cond instanceof Date) &&
    !mongoose.Types.ObjectId.isValid(cond)
  ) {
    for (const [op, target] of Object.entries(cond)) {
      if (op === "$ne") {
        if (String(val) === String(target)) return false;
      } else if (op === "$in") {
        if (!target.some((t) => String(t) === String(val))) return false;
      } else if (op === "$nin") {
        if (target.some((t) => String(t) === String(val))) return false;
      } else if (op === "$gt") {
        if (!(Number(val) > Number(target))) return false;
      } else if (op === "$gte") {
        if (val < target) return false;
      } else if (op === "$lt") {
        if (!(val < target)) return false;
      } else if (op === "$lte") {
        if (!(val <= target)) return false;
      } else if (op === "$regex") {
        const re = new RegExp(target, cond.$options || "");
        if (!re.test(String(val || ""))) return false;
      } else if (op === "$options") {
        // handled by $regex
      }
    }
    return true;
  }
  if (val instanceof Date && cond instanceof Date) {
    return val.getTime() === cond.getTime();
  }
  return String(val) === String(cond);
}

function getByPath(obj, path) {
  return path.split(".").reduce((acc, part) => (acc ? acc[part] : undefined), obj);
}

function matchesFilter(doc, filter = {}) {
  if (!filter || Object.keys(filter).length === 0) return true;
  for (const [key, cond] of Object.entries(filter)) {
    if (key === "$or") {
      if (!cond.some((sub) => matchesFilter(doc, sub))) return false;
    } else if (key === "$and") {
      if (!cond.every((sub) => matchesFilter(doc, sub))) return false;
    } else {
      const val = getByPath(doc, key);
      if (!matchesCondition(val, cond)) return false;
    }
  }
  return true;
}

function createInMemoryCollection(name, { defaults = {}, onBeforeSave, wrapDoc } = {}) {
  const store = [];

  const attachHelpers = (doc) => {
    if (wrapDoc) wrapDoc(doc);
    doc.toObject = () => structuredClone(stripMethods(doc));
    doc.save = async () => {
      if (onBeforeSave) await onBeforeSave(doc);
      const existingIdx = store.findIndex(
        (d) => String(d._id) === String(doc._id),
      );
      doc.updatedAt = new Date();
      if (existingIdx >= 0) {
        store[existingIdx] = doc;
      } else {
        store.push(doc);
      }
      return doc;
    };
    return doc;
  };

  function stripMethods(obj) {
    if (Array.isArray(obj)) return obj.map(stripMethods);
    if (obj instanceof Date || obj instanceof mongoose.Types.ObjectId) return obj;
    if (obj && typeof obj === "object") {
      const out = {};
      for (const [k, v] of Object.entries(obj)) {
        if (typeof v === "function") continue;
        out[k] = stripMethods(v);
      }
      return out;
    }
    return obj;
  }

  function Model(data = {}) {
    const base = structuredClone(defaults);
    const doc = Object.assign(base, data);
    if (!doc._id) doc._id = new mongoose.Types.ObjectId();
    if (!doc.createdAt) doc.createdAt = new Date();
    if (Array.isArray(doc.items)) {
      doc.items = doc.items.map((it) => ({
        _id: it._id || new mongoose.Types.ObjectId(),
        ...it,
      }));
    }
    return attachHelpers(doc);
  }

  function makeQuery(execFn) {
    const state = {
      populates: [],
      sortSpec: null,
      limitVal: null,
      skipVal: 0,
      isLean: false,
    };
    const q = {
      populate(path) {
        state.populates.push(path);
        return q;
      },
      select() {
        return q;
      },
      sort(spec) {
        state.sortSpec = spec;
        return q;
      },
      limit(n) {
        state.limitVal = n;
        return q;
      },
      skip(n) {
        state.skipVal = n;
        return q;
      },
      lean() {
        state.isLean = true;
        return q;
      },
      then(resolve, reject) {
        return Promise.resolve()
          .then(() => execFn(state))
          .then(resolve, reject);
      },
    };
    return q;
  }

  Model._store = store;

  Model.find = (filter = {}) =>
    makeQuery((state) => {
      let res = store.filter((d) => matchesFilter(d, filter));
      if (state.sortSpec) {
        const entries = Object.entries(state.sortSpec);
        res = [...res].sort((a, b) => {
          for (const [field, dir] of entries) {
            const av = a[field] ?? 0;
            const bv = b[field] ?? 0;
            if (av < bv) return -1 * dir;
            if (av > bv) return 1 * dir;
          }
          return 0;
        });
      }
      if (state.skipVal) res = res.slice(state.skipVal);
      if (state.limitVal !== null) res = res.slice(0, state.limitVal);
      return state.isLean ? res.map((d) => stripMethods(d)) : res;
    });

  Model.findById = (id) =>
    makeQuery((state) => {
      const found = store.find((d) => String(d._id) === String(id)) || null;
      if (!found) return null;
      return state.isLean ? stripMethods(found) : found;
    });

  Model.findOne = (filter = {}) =>
    makeQuery((state) => {
      const found = store.find((d) => matchesFilter(d, filter)) || null;
      if (!found) return null;
      return state.isLean ? stripMethods(found) : found;
    });

  Model.countDocuments = async (filter = {}) =>
    store.filter((d) => matchesFilter(d, filter)).length;

  Model.exists = async (filter = {}) => {
    const found = store.find((d) => matchesFilter(d, filter));
    return found ? { _id: found._id } : null;
  };

  Model.aggregate = async (pipeline = []) => {
    let rows = store.map((d) => stripMethods(d));
    for (const stage of pipeline) {
      if (stage.$match) {
        rows = rows.filter((d) => matchesFilter(d, stage.$match));
      } else if (stage.$group && name === "GoodsReceivedNote") {
        const now = new Date();
        rows = [
          {
            _id: null,
            totalBilled: rows.reduce((s, g) => s + (g.total || 0), 0),
            totalPaid: rows.reduce((s, g) => s + (g.amountPaid || 0), 0),
            totalOutstanding: rows.reduce((s, g) => s + (g.balanceDue || 0), 0),
            overdueCount: rows.filter(
              (g) =>
                (g.balanceDue || 0) > 0 &&
                g.dueDate &&
                new Date(g.dueDate) < now,
            ).length,
          },
        ];
      }
    }
    return rows;
  };

  return Model;
}

function createTenantStore() {
  const counters = new Map();
  const Counter = {
    findById(id) {
      return {
        lean: async () =>
          counters.has(id) ? { _id: id, seq: counters.get(id) } : null,
      };
    },
    async updateOne(filter, update) {
      if (!counters.has(filter._id) && update.$setOnInsert) {
        counters.set(filter._id, update.$setOnInsert.seq ?? 0);
      }
    },
    async findOneAndUpdate(filter, update) {
      const cur = counters.get(filter._id) ?? 0;
      let next = cur;
      if (update.$inc?.seq !== undefined) next = cur + update.$inc.seq;
      if (update.$max?.seq !== undefined) next = Math.max(cur, update.$max.seq);
      counters.set(filter._id, next);
      return { _id: filter._id, seq: next };
    },
  };

  const Settings = createInMemoryCollection("Settings", {
    defaults: {
      currency: { code: "USD", symbol: "$", position: "before" },
      dateTime: { timezone: "UTC" },
    },
  });

  const Vendor = createInMemoryCollection("Vendor");
  const Expense = createInMemoryCollection("Expense", {
    defaults: { status: "active" },
  });

  const Product = createInMemoryCollection("Product", {
    defaults: { stockQuantity: 0, costPrice: 0, variants: [] },
    wrapDoc(doc) {
      if (Array.isArray(doc.variants)) {
        doc.variants.id = (vid) =>
          doc.variants.find((v) => String(v._id) === String(vid)) || null;
      }
    },
  });

  const PurchaseOrder = createInMemoryCollection("PurchaseOrder", {
    defaults: {
      status: "draft",
      payments: [],
      amountPaid: 0,
      balanceDue: 0,
      paymentStatus: "unpaid",
      editHistory: [],
    },
    onBeforeSave(doc) {
      if (doc.total !== undefined) {
        doc.total = round2(doc.total);
        doc.amountPaid = round2(doc.amountPaid || 0);
        let balance = round2(doc.total - doc.amountPaid);
        if (balance <= 0.005) {
          balance = 0;
          doc.paymentStatus = doc.total > 0 ? "paid" : "unpaid";
        } else if (doc.amountPaid > 0) {
          doc.paymentStatus = "partially_paid";
        } else {
          doc.paymentStatus = "unpaid";
        }
        doc.balanceDue = Math.max(0, balance);
      }
    },
  });

  const GoodsReceivedNote = createInMemoryCollection("GoodsReceivedNote", {
    defaults: {
      status: "draft",
      inventoryApplied: false,
      payments: [],
      advanceApplied: 0,
      amountPaid: 0,
      balanceDue: 0,
      paymentStatus: "unpaid",
      editHistory: [],
    },
    onBeforeSave(doc) {
      if (doc.total !== undefined) {
        doc.total = round2(doc.total);
        doc.amountPaid = round2(doc.amountPaid || 0);
        let balance = round2(doc.total - doc.amountPaid);
        if (balance <= 0.005) {
          balance = 0;
          doc.paymentStatus = doc.total > 0 ? "paid" : "unpaid";
        } else if (doc.amountPaid > 0) {
          doc.paymentStatus = "partially_paid";
        } else {
          doc.paymentStatus = "unpaid";
        }
        doc.balanceDue = Math.max(0, balance);
      }
    },
  });

  const SupplierPayment = createInMemoryCollection("SupplierPayment", {
    defaults: { status: "active", method: "Bank Transfer", editHistory: [] },
  });

  return {
    Counter,
    Settings,
    Vendor,
    Expense,
    Product,
    PurchaseOrder,
    GoodsReceivedNote,
    SupplierPayment,
  };
}

// Install getTenantModels hook in require.cache before requiring controllers
const tenantModelsPath = require.resolve("../models/tenantModels");
require(tenantModelsPath);
require.cache[tenantModelsPath].exports.getTenantModels = (conn) => conn;

const {
  getPurchaseOrders,
  getPurchaseOrderById,
  createPurchaseOrder,
  updatePurchaseOrder,
  deletePurchaseOrder,
} = require("../controllers/purchaseOrderController");
const {
  getGRNs,
  getGRNById,
  createGRN,
  confirmGRN,
  cancelGRN,
  deleteGRN,
} = require("../controllers/grnController");
const {
  getSupplierPayments,
  createSupplierPayment,
  updateSupplierPayment,
  deleteSupplierPayment,
} = require("../controllers/supplierPaymentController");
const { getVendorSummary } = require("../controllers/vendorController");
const { getSupplierPayablesReport } = require("../services/reportingService");

async function callController(fn, { dbConnection, body = {}, params = {}, query = {}, user } = {}) {
  const req = {
    dbConnection,
    body,
    params,
    query,
    user: user || { name: "Test Admin", email: "admin@test.com" },
  };
  let statusCode = 200;
  let payload;
  const res = {
    status(code) {
      statusCode = code;
      return res;
    },
    json(data) {
      payload = data;
      return res;
    },
  };
  await fn(req, res);
  return { statusCode, data: payload };
}

test("End-to-end PO -> partial GRNs -> inventory/costPrice -> supplier payments -> cancellation & reports", async () => {
  const db = createTenantStore();

  // Seed vendor, simple product, and variant product
  const vendor = await new db.Vendor({
    name: "Acme Wholesale",
    email: "orders@acme.test",
    phone: "555-0100",
    contactPerson: "Jane Doe",
  }).save();

  const simpleProduct = await new db.Product({
    name: "Canvas Tote",
    sku: "TOTE-01",
    stockQuantity: 10,
    costPrice: 8,
  }).save();

  const vSmallId = new mongoose.Types.ObjectId();
  const vLargeId = new mongoose.Types.ObjectId();
  const variantProduct = await new db.Product({
    name: "Cotton Tee",
    sku: "TEE",
    stockQuantity: 15,
    costPrice: 5,
    variants: [
      { _id: vSmallId, title: "Small", sku: "TEE-S", stockQuantity: 5 },
      { _id: vLargeId, title: "Large", sku: "TEE-L", stockQuantity: 10 },
    ],
  }).save();

  // 1. Validation on createPurchaseOrder
  const badPO = await callController(createPurchaseOrder, {
    dbConnection: db,
    body: { items: [] },
  });
  assert.equal(badPO.statusCode, 400);

  // 2. Create PO with 2 items + tax + shipping - discount
  const poRes = await callController(createPurchaseOrder, {
    dbConnection: db,
    body: {
      vendor: vendor._id,
      status: "sent",
      shippingCost: 20,
      discount: 10,
      items: [
        {
          product: simpleProduct._id,
          name: simpleProduct.name,
          sku: simpleProduct.sku,
          orderedQty: 10,
          unitCost: 12,
          taxRate: 10,
        },
        {
          product: variantProduct._id,
          variantId: vSmallId,
          variantTitle: "Small",
          name: variantProduct.name,
          sku: "TEE-S",
          orderedQty: 20,
          unitCost: 6,
          taxRate: 0,
        },
      ],
    },
  });
  assert.equal(poRes.statusCode, 201);
  const po = poRes.data;
  assert.match(po.poNumber, /^PO-\d{4}-0001$/);
  // subtotal = 10*12 + 20*6 = 240, tax = 12, ship = 20, disc = 10 => total = 262
  assert.equal(po.subtotal, 240);
  assert.equal(po.tax, 12);
  assert.equal(po.total, 262);
  assert.equal(po.vendorInfo.name, "Acme Wholesale");

  // 3. Partial GRN #1 (confirmNow: true) receiving 4 Totes @ $15 and 10 Small Tees @ $7
  const grn1Res = await callController(createGRN, {
    dbConnection: db,
    body: {
      purchaseOrder: po._id,
      supplierInvoiceNumber: "BILL-101",
      dueDate: new Date("2020-01-01"), // overdue date for payables report check
      confirmNow: true,
      items: [
        {
          poItemId: po.items[0]._id,
          product: simpleProduct._id,
          name: simpleProduct.name,
          orderedQty: 10,
          receivedQty: 4,
          unitCost: 15,
          taxRate: 10,
        },
        {
          poItemId: po.items[1]._id,
          product: variantProduct._id,
          variantId: vSmallId,
          variantTitle: "Small",
          name: variantProduct.name,
          orderedQty: 20,
          receivedQty: 10,
          unitCost: 7,
          taxRate: 0,
        },
      ],
    },
  });
  assert.equal(grn1Res.statusCode, 201);
  const grn1 = grn1Res.data;
  assert.match(grn1.grnNumber, /^GRN-\d{4}-0001$/);
  assert.equal(grn1.status, "confirmed");
  assert.equal(grn1.inventoryApplied, true);
  // 4*15 (60 + 6 tax) + 10*7 (70) = 136
  assert.equal(grn1.total, 136);
  assert.equal(grn1.balanceDue, 136);

  // Verify stock & costPrice updated
  const updatedSimple = await db.Product.findById(simpleProduct._id);
  assert.equal(updatedSimple.stockQuantity, 14); // 10 + 4
  assert.equal(updatedSimple.costPrice, 15);

  const updatedVarProd = await db.Product.findById(variantProduct._id);
  assert.equal(updatedVarProd.variants.id(vSmallId).stockQuantity, 15); // 5 + 10
  assert.equal(updatedVarProd.stockQuantity, 25); // 15 + 10
  assert.equal(updatedVarProd.costPrice, 7);

  // Verify PO status is now partially_received
  const poAfterGrn1 = await db.PurchaseOrder.findById(po._id);
  assert.equal(poAfterGrn1.status, "partially_received");
  assert.equal(poAfterGrn1.items[0].receivedQty, 4);
  assert.equal(poAfterGrn1.items[1].receivedQty, 10);

  // Editing PO items should now be blocked
  const blockedPOEdit = await callController(updatePurchaseOrder, {
    dbConnection: db,
    params: { id: po._id },
    body: { items: poAfterGrn1.items },
  });
  assert.equal(blockedPOEdit.statusCode, 400);

  // Deleting PO with linked GRN should be blocked
  const blockedPODelete = await callController(deletePurchaseOrder, {
    dbConnection: db,
    params: { id: po._id },
  });
  assert.equal(blockedPODelete.statusCode, 400);

  // 4. Create GRN #2 as draft for remaining quantities, then confirm it
  const grn2DraftRes = await callController(createGRN, {
    dbConnection: db,
    body: {
      purchaseOrder: po._id,
      supplierInvoiceNumber: "BILL-102",
      confirmNow: false,
      items: [
        {
          poItemId: po.items[0]._id,
          product: simpleProduct._id,
          name: simpleProduct.name,
          orderedQty: 10,
          receivedQty: 6,
          unitCost: 15,
          taxRate: 10,
        },
        {
          poItemId: po.items[1]._id,
          product: variantProduct._id,
          variantId: vSmallId,
          variantTitle: "Small",
          name: variantProduct.name,
          orderedQty: 20,
          receivedQty: 10,
          unitCost: 7,
          taxRate: 0,
        },
      ],
    },
  });
  assert.equal(grn2DraftRes.statusCode, 201);
  const grn2 = grn2DraftRes.data;
  assert.equal(grn2.status, "draft");
  assert.equal(grn2.inventoryApplied, false);
  // Draft GRN must NOT touch stock yet
  assert.equal((await db.Product.findById(simpleProduct._id)).stockQuantity, 14);

  // Payments on draft GRN must be rejected
  const draftPayRes = await callController(createSupplierPayment, {
    dbConnection: db,
    body: { grnId: grn2._id, amount: 10 },
  });
  assert.equal(draftPayRes.statusCode, 400);

  // Confirm GRN #2
  const confirm2Res = await callController(confirmGRN, {
    dbConnection: db,
    params: { id: grn2._id },
  });
  assert.equal(confirm2Res.statusCode, 200);
  assert.equal(confirm2Res.data.status, "confirmed");
  assert.equal(confirm2Res.data.inventoryApplied, true);

  // Re-confirming must fail
  const reconfirm = await callController(confirmGRN, {
    dbConnection: db,
    params: { id: grn2._id },
  });
  assert.equal(reconfirm.statusCode, 400);

  // Stock & PO status now fully received
  assert.equal((await db.Product.findById(simpleProduct._id)).stockQuantity, 20);
  assert.equal(
    (await db.Product.findById(variantProduct._id)).variants.id(vSmallId)
      .stockQuantity,
    25,
  );
  const poAfterGrn2 = await db.PurchaseOrder.findById(po._id);
  assert.equal(poAfterGrn2.status, "received");

  // 5. Direct GRN without PO
  const directGrnRes = await callController(createGRN, {
    dbConnection: db,
    body: {
      vendor: vendor._id,
      supplierInvoiceNumber: "DIRECT-500",
      confirmNow: true,
      items: [
        {
          product: simpleProduct._id,
          name: simpleProduct.name,
          receivedQty: 5,
          unitCost: 16,
          taxRate: 0,
        },
      ],
    },
  });
  assert.equal(directGrnRes.statusCode, 201);
  assert.equal(directGrnRes.data.purchaseOrder, null);
  assert.equal((await db.Product.findById(simpleProduct._id)).stockQuantity, 25);
  assert.equal((await db.Product.findById(simpleProduct._id)).costPrice, 16);

  // 6. Supplier payments on GRN #1 (total = 136)
  // Overpayment rejected
  const overPay = await callController(createSupplierPayment, {
    dbConnection: db,
    body: { grnId: grn1._id, amount: 200 },
  });
  assert.equal(overPay.statusCode, 400);

  // Partial payment of 50
  const pay1 = await callController(createSupplierPayment, {
    dbConnection: db,
    body: {
      grnId: grn1._id,
      amount: 50,
      method: "Bank Transfer",
      reference: "TX-1",
    },
  });
  assert.equal(pay1.statusCode, 201);
  assert.equal(pay1.data.grn.amountPaid, 50);
  assert.equal(pay1.data.grn.balanceDue, 86);
  assert.equal(pay1.data.grn.paymentStatus, "partially_paid");

  // Cancelling GRN #1 while payment exists must be blocked
  const blockedCancel = await callController(cancelGRN, {
    dbConnection: db,
    params: { id: grn1._id },
  });
  assert.equal(blockedCancel.statusCode, 400);

  // Update payment from 50 -> 136 (fully paid)
  const payUpdate = await callController(updateSupplierPayment, {
    dbConnection: db,
    params: { id: pay1.data.payment._id },
    body: { amount: 136 },
  });
  assert.equal(payUpdate.statusCode, 200);
  assert.equal(payUpdate.data.grn.amountPaid, 136);
  assert.equal(payUpdate.data.grn.balanceDue, 0);
  assert.equal(payUpdate.data.grn.paymentStatus, "paid");

  // 7. Cancel GRN #2 (no payments) -> reverses stock & sets PO back to partially_received
  const cancel2Res = await callController(cancelGRN, {
    dbConnection: db,
    params: { id: grn2._id },
  });
  assert.equal(cancel2Res.statusCode, 200);
  assert.equal(cancel2Res.data.status, "cancelled");
  assert.equal(cancel2Res.data.inventoryApplied, false);
  // 25 - 6 Totes = 19
  assert.equal((await db.Product.findById(simpleProduct._id)).stockQuantity, 19);
  assert.equal(
    (await db.PurchaseOrder.findById(po._id)).status,
    "partially_received",
  );

  // Deleting confirmed GRN #1 blocked; deleting cancelled GRN #2 allowed
  assert.equal(
    (await callController(deleteGRN, { dbConnection: db, params: { id: grn1._id } }))
      .statusCode,
    400,
  );
  assert.equal(
    (await callController(deleteGRN, { dbConnection: db, params: { id: grn2._id } }))
      .statusCode,
    200,
  );

  // 8. Payables report & Vendor summary
  const payablesReport = await getSupplierPayablesReport({ dbConnection: db });
  // Confirmed GRNs left: grn1 (136, paid 136) + directGrn (80, paid 0)
  assert.equal(payablesReport.summary.grnCount, 2);
  assert.equal(payablesReport.summary.totalBilled, 216);
  assert.equal(payablesReport.summary.totalPaid, 136);
  assert.equal(payablesReport.summary.totalOutstanding, 80);
  assert.equal(payablesReport.vendorBreakdown.length, 1);
  assert.equal(payablesReport.vendorBreakdown[0].balanceDue, 80);

  const vendorSummaryRes = await callController(getVendorSummary, {
    dbConnection: db,
    params: { id: vendor._id },
  });
  assert.equal(vendorSummaryRes.statusCode, 200);
  assert.equal(vendorSummaryRes.data.stats.poCount, 1);
  assert.equal(vendorSummaryRes.data.stats.grnCount, 2);
  assert.equal(vendorSummaryRes.data.stats.totalPurchases, 216);
  assert.equal(vendorSummaryRes.data.stats.totalPaid, 136);
  assert.equal(vendorSummaryRes.data.stats.outstandingPayable, 80);

  // Delete payment on GRN #1 -> reverts GRN #1 back to unpaid
  const payDelete = await callController(deleteSupplierPayment, {
    dbConnection: db,
    params: { id: pay1.data.payment._id },
  });
  assert.equal(payDelete.statusCode, 200);
  assert.equal(payDelete.data.grn.amountPaid, 0);
  assert.equal(payDelete.data.grn.balanceDue, 136);
  assert.equal(payDelete.data.grn.paymentStatus, "unpaid");

  // List endpoints work cleanly
  const poList = await callController(getPurchaseOrders, {
    dbConnection: db,
    query: { page: "1", limit: "10" },
  });
  assert.equal(poList.statusCode, 200);
  assert.equal(poList.data.total, 1);

  const grnList = await callController(getGRNs, {
    dbConnection: db,
    query: { page: "1", limit: "10" },
  });
  assert.equal(grnList.statusCode, 200);
  assert.equal(grnList.data.total, 2);

  const poDetail = await callController(getPurchaseOrderById, {
    dbConnection: db,
    params: { id: po._id },
  });
  assert.equal(poDetail.statusCode, 200);
  assert.equal(poDetail.data.grns.length, 1);

  const grnDetail = await callController(getGRNById, {
    dbConnection: db,
    params: { id: grn1._id },
  });
  assert.equal(grnDetail.statusCode, 200);
  assert.equal(grnDetail.data.payments.length, 0);

  const paymentsList = await callController(getSupplierPayments, {
    dbConnection: db,
    query: { page: "1", limit: "10" },
  });
  assert.equal(paymentsList.statusCode, 200);
  assert.equal(paymentsList.data.total, 0);
});

test("Advance payments on PO before receiving stock -> FIFO allocation to GRNs -> cancel/edit/delete sync", async () => {
  const db = createTenantStore();

  const vendor = await new db.Vendor({
    name: "Advance Supplier Co",
    email: "ap@advance.test",
  }).save();

  const product = await new db.Product({
    name: "Packing Tape",
    sku: "TAPE-01",
    stockQuantity: 0,
    costPrice: 5,
  }).save();

  // 1. Create PO for 10 units @ $20 = $200
  const poRes = await callController(createPurchaseOrder, {
    dbConnection: db,
    body: {
      vendor: vendor._id,
      status: "sent",
      items: [
        {
          product: product._id,
          name: product.name,
          sku: product.sku,
          orderedQty: 10,
          unitCost: 20,
          taxRate: 0,
        },
      ],
    },
  });
  assert.equal(poRes.statusCode, 201);
  const po = poRes.data;
  assert.equal(po.total, 200);
  assert.equal(po.balanceDue, 200);
  assert.equal(po.paymentStatus, "unpaid");

  // 2. Record partial advance payment of $150 on the PO before any GRN exists
  const advPayRes = await callController(createSupplierPayment, {
    dbConnection: db,
    body: {
      purchaseOrderId: po._id,
      amount: 150,
      method: "Bank Transfer",
      reference: "ADV-001",
    },
  });
  assert.equal(advPayRes.statusCode, 201);
  assert.equal(advPayRes.data.payment.grn, null);
  assert.equal(advPayRes.data.purchaseOrder.amountPaid, 150);
  assert.equal(advPayRes.data.purchaseOrder.balanceDue, 50);
  assert.equal(advPayRes.data.purchaseOrder.paymentStatus, "partially_paid");

  // Overpayment on PO rejected
  const overPO = await callController(createSupplierPayment, {
    dbConnection: db,
    body: { purchaseOrderId: po._id, amount: 60 },
  });
  assert.equal(overPO.statusCode, 400);

  // PO cannot be cancelled or deleted while payment exists
  assert.equal(
    (
      await callController(updatePurchaseOrder, {
        dbConnection: db,
        params: { id: po._id },
        body: { status: "cancelled" },
      })
    ).statusCode,
    400,
  );
  assert.equal(
    (
      await callController(deletePurchaseOrder, {
        dbConnection: db,
        params: { id: po._id },
      })
    ).statusCode,
    400,
  );

  // Report shows unapplied advance before GRN arrives
  const preGrnReport = await getSupplierPayablesReport({ dbConnection: db });
  assert.equal(preGrnReport.summary.advancePaid, 150);
  assert.equal(preGrnReport.summary.totalBilled, 0);

  // 3. Receive & confirm GRN #1 for 4 units ($80) -> advance covers all $80!
  const grn1Res = await callController(createGRN, {
    dbConnection: db,
    body: {
      purchaseOrder: po._id,
      confirmNow: true,
      items: [
        {
          poItemId: po.items[0]._id,
          product: product._id,
          name: product.name,
          orderedQty: 10,
          receivedQty: 4,
          unitCost: 20,
          taxRate: 0,
        },
      ],
    },
  });
  assert.equal(grn1Res.statusCode, 201);
  assert.equal(grn1Res.data.advanceApplied, 80);
  assert.equal(grn1Res.data.amountPaid, 80);
  assert.equal(grn1Res.data.balanceDue, 0);
  assert.equal(grn1Res.data.paymentStatus, "paid");

  // 4. Receive & confirm GRN #2 for 6 units ($120) -> remaining $70 advance applies FIFO, leaving $50 balanceDue
  const grn2Res = await callController(createGRN, {
    dbConnection: db,
    body: {
      purchaseOrder: po._id,
      confirmNow: true,
      items: [
        {
          poItemId: po.items[0]._id,
          product: product._id,
          name: product.name,
          orderedQty: 10,
          receivedQty: 6,
          unitCost: 20,
          taxRate: 0,
        },
      ],
    },
  });
  assert.equal(grn2Res.statusCode, 201);
  assert.equal(grn2Res.data.advanceApplied, 70);
  assert.equal(grn2Res.data.amountPaid, 70);
  assert.equal(grn2Res.data.balanceDue, 50);
  assert.equal(grn2Res.data.paymentStatus, "partially_paid");

  // Unapplied advance is now 0
  const midReport = await getSupplierPayablesReport({ dbConnection: db });
  assert.equal(midReport.summary.advancePaid, 0);
  assert.equal(midReport.summary.totalBilled, 200);
  assert.equal(midReport.summary.totalPaid, 150);
  assert.equal(midReport.summary.totalOutstanding, 50);

  // 5. Cancel GRN #1 (only had PO advance, no direct payments) -> allowed, and all $150 advance shifts to GRN #2 ($120 paid) leaving $30 unapplied!
  const cancel1Res = await callController(cancelGRN, {
    dbConnection: db,
    params: { id: grn1Res.data._id },
  });
  assert.equal(cancel1Res.statusCode, 200);
  const grn2AfterCancel1 = await db.GoodsReceivedNote.findById(grn2Res.data._id);
  assert.equal(grn2AfterCancel1.advanceApplied, 120);
  assert.equal(grn2AfterCancel1.balanceDue, 0);
  assert.equal(grn2AfterCancel1.paymentStatus, "paid");

  const postCancelReport = await getSupplierPayablesReport({ dbConnection: db });
  assert.equal(postCancelReport.summary.advancePaid, 30);

  const vendorSummary = await callController(getVendorSummary, {
    dbConnection: db,
    params: { id: vendor._id },
  });
  assert.equal(vendorSummary.data.stats.totalPaid, 150);
  assert.equal(vendorSummary.data.stats.advancePaid, 30);

  // 6. Edit PO advance payment down from $150 to $100 -> GRN #2 resyncs to $100 paid, $20 due
  const editAdvRes = await callController(updateSupplierPayment, {
    dbConnection: db,
    params: { id: advPayRes.data.payment._id },
    body: { amount: 100 },
  });
  assert.equal(editAdvRes.statusCode, 200);
  assert.equal(editAdvRes.data.purchaseOrder.amountPaid, 100);
  assert.equal(editAdvRes.data.purchaseOrder.balanceDue, 100);
  const grn2AfterEdit = await db.GoodsReceivedNote.findById(grn2Res.data._id);
  assert.equal(grn2AfterEdit.advanceApplied, 100);
  assert.equal(grn2AfterEdit.balanceDue, 20);
  assert.equal(grn2AfterEdit.paymentStatus, "partially_paid");

  // 7. Delete PO advance payment -> PO and GRN #2 both revert to unpaid
  const delAdvRes = await callController(deleteSupplierPayment, {
    dbConnection: db,
    params: { id: advPayRes.data.payment._id },
  });
  assert.equal(delAdvRes.statusCode, 200);
  assert.equal(delAdvRes.data.purchaseOrder.amountPaid, 0);
  assert.equal(delAdvRes.data.purchaseOrder.paymentStatus, "unpaid");
  const grn2AfterDel = await db.GoodsReceivedNote.findById(grn2Res.data._id);
  assert.equal(grn2AfterDel.advanceApplied, 0);
  assert.equal(grn2AfterDel.amountPaid, 0);
  assert.equal(grn2AfterDel.balanceDue, 120);
  assert.equal(grn2AfterDel.paymentStatus, "unpaid");
});

test("Legacy PO with stale balanceDue: 0 still exposes computed balanceDue and accepts payments", async () => {
  const db = createTenantStore();
  const vendor = await new db.Vendor({ name: "Legacy Vendor" }).save();

  // Simulate a PO document saved before balanceDue existed (hydrated with balanceDue: 0)
  const legacyPO = new db.PurchaseOrder({
    poNumber: "PO-2026-0099",
    vendor: vendor._id,
    status: "sent",
    subtotal: 500,
    total: 500,
    amountPaid: 0,
    balanceDue: 0,
  });
  db.PurchaseOrder._store.push(legacyPO);

  const listRes = await callController(getPurchaseOrders, {
    dbConnection: db,
    query: { page: "1", limit: "10" },
  });
  assert.equal(listRes.statusCode, 200);
  assert.equal(listRes.data.data[0].balanceDue, 500);
  assert.equal(listRes.data.data[0].paymentStatus, "unpaid");

  const viewRes = await callController(getPurchaseOrderById, {
    dbConnection: db,
    params: { id: legacyPO._id },
  });
  assert.equal(viewRes.statusCode, 200);
  assert.equal(viewRes.data.balanceDue, 500);

  const payRes = await callController(createSupplierPayment, {
    dbConnection: db,
    body: { purchaseOrderId: legacyPO._id, amount: 250, method: "Cash" },
  });
  assert.equal(payRes.statusCode, 201);
  assert.equal(payRes.data.purchaseOrder.amountPaid, 250);
  assert.equal(payRes.data.purchaseOrder.balanceDue, 250);
  assert.equal(payRes.data.purchaseOrder.paymentStatus, "partially_paid");
});
