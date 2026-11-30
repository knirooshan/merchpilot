const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const purchaseOrderSchema = require("../models/PurchaseOrder");
const goodsReceivedNoteSchema = require("../models/GoodsReceivedNote");
const supplierPaymentSchema = require("../models/SupplierPayment");
const { getTenantModels } = require("../models/tenantModels");

function createDetachedConn() {
  const models = {};
  return {
    models,
    model(name, schema) {
      if (!models[name]) {
        const m = new mongoose.Mongoose();
        models[name] = m.model(name, schema);
      }
      return models[name];
    },
  };
}

function runPreSaveHooks(doc, schema) {
  const pres = schema?.s?.hooks?._pres?.get("save") || [];
  return new Promise((resolve, reject) => {
    let idx = 0;
    const next = (err) => {
      if (err) return reject(err);
      const hook = pres[idx++];
      if (!hook) return resolve();
      try {
        const res = hook.fn.call(doc, next);
        if (res && typeof res.then === "function") {
          res.then(() => next()).catch(reject);
        }
      } catch (e) {
        reject(e);
      }
    };
    next();
  });
}

test("getTenantModels registers PurchaseOrder, GoodsReceivedNote, and SupplierPayment", () => {
  const fakeConn = createDetachedConn();
  const models = getTenantModels(fakeConn);

  assert.ok(models.PurchaseOrder, "PurchaseOrder model should be registered");
  assert.ok(
    models.GoodsReceivedNote,
    "GoodsReceivedNote model should be registered",
  );
  assert.ok(
    models.SupplierPayment,
    "SupplierPayment model should be registered",
  );
  assert.equal(getTenantModels(null), null);
});

test("PurchaseOrder schema validates required fields, enums, and defaults", async () => {
  const conn = createDetachedConn();
  const PurchaseOrder = conn.model("PurchaseOrder", purchaseOrderSchema);

  const invalid = new PurchaseOrder({
    status: "invalid_status",
    items: [{ orderedQty: -1, unitCost: -5, total: 0 }],
  });
  const err = invalid.validateSync();
  assert.ok(err.errors.vendor, "vendor should be required");
  assert.ok(err.errors.status, "invalid status should fail enum check");
  assert.ok(err.errors["items.0.name"], "item name should be required");
  assert.ok(
    err.errors["items.0.orderedQty"],
    "negative orderedQty should fail min check",
  );
  assert.ok(
    err.errors["items.0.unitCost"],
    "negative unitCost should fail min check",
  );

  const valid = new PurchaseOrder({
    poNumber: "PO-2026-0001",
    vendor: new mongoose.Types.ObjectId(),
    items: [
      {
        name: "Widget A",
        orderedQty: 10,
        unitCost: 25,
        total: 250,
      },
    ],
    subtotal: 250,
    total: 250,
  });
  assert.equal(valid.validateSync(), undefined);
  assert.equal(valid.status, "draft");
  assert.equal(valid.items[0].receivedQty, 0);

  // Pre-save payment hook on PurchaseOrder
  await runPreSaveHooks(valid, purchaseOrderSchema);
  assert.equal(valid.balanceDue, 250);
  assert.equal(valid.paymentStatus, "unpaid");

  valid.amountPaid = 100;
  await runPreSaveHooks(valid, purchaseOrderSchema);
  assert.equal(valid.balanceDue, 150);
  assert.equal(valid.paymentStatus, "partially_paid");

  valid.amountPaid = 249.996;
  await runPreSaveHooks(valid, purchaseOrderSchema);
  assert.equal(valid.balanceDue, 0);
  assert.equal(valid.paymentStatus, "paid");
});

test("GoodsReceivedNote schema validates required fields and pre-save payment status hook", async () => {
  const conn = createDetachedConn();
  const GoodsReceivedNote = conn.model(
    "GoodsReceivedNote",
    goodsReceivedNoteSchema,
  );

  const invalid = new GoodsReceivedNote({
    status: "bad_status",
    items: [{ receivedQty: -2, unitCost: 10, total: 0 }],
  });
  const err = invalid.validateSync();
  assert.ok(err.errors.vendor, "vendor should be required");
  assert.ok(err.errors.status, "status should be validated");
  assert.ok(err.errors["items.0.receivedQty"], "receivedQty min 0");

  // Unpaid state
  const grn = new GoodsReceivedNote({
    grnNumber: "GRN-2026-0001",
    vendor: new mongoose.Types.ObjectId(),
    items: [{ name: "Widget A", receivedQty: 5, unitCost: 20, total: 100 }],
    subtotal: 100,
    total: 100.004,
    amountPaid: 0,
  });
  assert.equal(grn.validateSync(), undefined);
  await runPreSaveHooks(grn, goodsReceivedNoteSchema);
  assert.equal(grn.total, 100);
  assert.equal(grn.balanceDue, 100);
  assert.equal(grn.paymentStatus, "unpaid");

  // Partially paid state
  grn.amountPaid = 40.25;
  await runPreSaveHooks(grn, goodsReceivedNoteSchema);
  assert.equal(grn.balanceDue, 59.75);
  assert.equal(grn.paymentStatus, "partially_paid");

  // Paid within <= 0.005 rounding tolerance
  grn.amountPaid = 99.996;
  await runPreSaveHooks(grn, goodsReceivedNoteSchema);
  assert.equal(grn.total, 100);
  assert.equal(grn.balanceDue, 0);
  assert.equal(grn.paymentStatus, "paid");

  // Zero-total GRN remains unpaid
  const zeroGrn = new GoodsReceivedNote({
    grnNumber: "GRN-2026-0002",
    vendor: new mongoose.Types.ObjectId(),
    items: [{ name: "Free Sample", receivedQty: 1, unitCost: 0, total: 0 }],
    subtotal: 0,
    total: 0,
    amountPaid: 0,
  });
  await runPreSaveHooks(zeroGrn, goodsReceivedNoteSchema);
  assert.equal(zeroGrn.balanceDue, 0);
  assert.equal(zeroGrn.paymentStatus, "unpaid");
});

test("SupplierPayment schema validates required fields, min amount, and enums", async () => {
  const conn = createDetachedConn();
  const SupplierPayment = conn.model("SupplierPayment", supplierPaymentSchema);

  const invalid = new SupplierPayment({
    amount: 0,
    method: "Crypto",
  });
  let err;
  try {
    await invalid.validate();
  } catch (e) {
    err = e;
  }
  assert.ok(err, "validation should fail");
  assert.ok(
    err.errors.purchaseOrder,
    "either grn or purchaseOrder should be required",
  );
  assert.ok(err.errors.vendor, "vendor should be required");
  assert.ok(err.errors.amount, "amount below 0.01 should fail");
  assert.ok(err.errors.method, "invalid method should fail enum check");

  const validGRNPay = new SupplierPayment({
    grn: new mongoose.Types.ObjectId(),
    vendor: new mongoose.Types.ObjectId(),
    amount: 50,
    method: "Bank Transfer",
  });
  await validGRNPay.validate();
  assert.equal(validGRNPay.status, "active");

  const validPOPay = new SupplierPayment({
    purchaseOrder: new mongoose.Types.ObjectId(),
    vendor: new mongoose.Types.ObjectId(),
    amount: 120,
    method: "Bank Transfer",
  });
  await validPOPay.validate();
  assert.equal(validPOPay.grn, null);
});
