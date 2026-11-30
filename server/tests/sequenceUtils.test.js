const test = require("node:test");
const assert = require("node:assert/strict");
const {
  generatePONumber,
  generateGRNNumber,
} = require("../utils/sequenceUtils");

function createMockCounter(initialCounters = {}) {
  const store = new Map(Object.entries(initialCounters));
  return {
    findById(id) {
      return {
        lean: async () => (store.has(id) ? { _id: id, seq: store.get(id) } : null),
      };
    },
    async updateOne(filter, update) {
      if (!store.has(filter._id) && update.$setOnInsert) {
        store.set(filter._id, update.$setOnInsert.seq ?? 0);
      }
    },
    async findOneAndUpdate(filter, update) {
      const id = filter._id;
      const cur = store.get(id) ?? 0;
      let next = cur;
      if (update.$inc?.seq !== undefined) next = cur + update.$inc.seq;
      if (update.$max?.seq !== undefined) next = Math.max(cur, update.$max.seq);
      store.set(id, next);
      return { _id: id, seq: next };
    },
  };
}

function createMockDocModel(field, initialDocs = []) {
  const docs = [...initialDocs];
  return {
    docs,
    find(query) {
      const regex = query[field]?.$regex ? new RegExp(query[field].$regex) : null;
      const matched = docs.filter((d) => !regex || regex.test(d[field]));
      return {
        select() {
          return {
            lean: async () => matched,
          };
        },
      };
    },
    async exists(query) {
      return docs.some((d) => d[field] === query[field]) ? { _id: "1" } : null;
    },
  };
}

test("generatePONumber generates sequential PO-YYYY-0001 numbers", async () => {
  const Counter = createMockCounter();
  const PurchaseOrder = createMockDocModel("poNumber");

  const po1 = await generatePONumber(Counter, PurchaseOrder, "2026-03-10", "UTC");
  assert.equal(po1, "PO-2026-0001");
  PurchaseOrder.docs.push({ poNumber: po1 });

  const po2 = await generatePONumber(Counter, PurchaseOrder, "2026-03-11", "UTC");
  assert.equal(po2, "PO-2026-0002");
});

test("generatePONumber recovers from stale counter collision", async () => {
  const Counter = createMockCounter({ po_2026: 1 });
  const PurchaseOrder = createMockDocModel("poNumber", [
    { poNumber: "PO-2026-0001" },
    { poNumber: "PO-2026-0002" },
    { poNumber: "PO-2026-0007" },
  ]);

  const next = await generatePONumber(Counter, PurchaseOrder, "2026-05-01", "UTC");
  assert.equal(next, "PO-2026-0008");
});

test("generateGRNNumber generates sequential GRN-YYYY-0001 numbers and recovers on collision", async () => {
  const Counter = createMockCounter();
  const GoodsReceivedNote = createMockDocModel("grnNumber");

  const grn1 = await generateGRNNumber(
    Counter,
    GoodsReceivedNote,
    "2026-03-10",
    "UTC",
  );
  assert.equal(grn1, "GRN-2026-0001");
  GoodsReceivedNote.docs.push({ grnNumber: grn1 });

  const grn2 = await generateGRNNumber(
    Counter,
    GoodsReceivedNote,
    "2026-03-12",
    "UTC",
  );
  assert.equal(grn2, "GRN-2026-0002");

  // Simulate stale counter behind existing docs
  const StaleCounter = createMockCounter({ grn_2026: 2 });
  GoodsReceivedNote.docs.push({ grnNumber: "GRN-2026-0003" });
  GoodsReceivedNote.docs.push({ grnNumber: "GRN-2026-0004" });

  const grn5 = await generateGRNNumber(
    StaleCounter,
    GoodsReceivedNote,
    "2026-03-15",
    "UTC",
  );
  assert.equal(grn5, "GRN-2026-0005");
});
