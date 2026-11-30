const {
  formatDateYMDInTimezone,
  getSafeTimezone,
} = require("../services/reportingService");

const MONTHS_UPPER = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];

/**
 * Find the maximum trailing integer suffix across existing documents matching a prefix regex.
 * Parses trailing digits in JS to avoid lexicographical sort bugs with unpadded or >4-digit numbers.
 */
async function findMaxNumericSuffix(Model, field, prefixRegex) {
  const docs = await Model.find({ [field]: { $regex: prefixRegex } })
    .select(field)
    .lean();
  let maxSeq = 0;
  for (const doc of docs) {
    const val = doc[field];
    if (typeof val !== "string") continue;
    const match = val.match(/(\d+)$/);
    if (match) {
      const num = Number(match[1]);
      if (Number.isFinite(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }
  return maxSeq;
}

/**
 * Atomically obtain the next sequence number for a given key.
 * Seeds from existing records once on first creation to prevent collisions with legacy docs.
 */
async function getNextSequence(Counter, key, seedFn) {
  const existing = await Counter.findById(key).lean();
  if (!existing) {
    const initialSeq = seedFn ? await seedFn() : 0;
    await Counter.updateOne(
      { _id: key },
      { $setOnInsert: { seq: initialSeq } },
      { upsert: true },
    );
  }
  const updated = await Counter.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { new: true, upsert: true },
  );
  return updated.seq;
}

/**
 * Obtain a unique formatted sequence number, automatically recovering if the Counter
 * was previously seeded too low and collides with an existing document.
 */
async function getUniqueSequence(
  Counter,
  key,
  Model,
  field,
  prefixRegex,
  formatFn,
) {
  const seq = await getNextSequence(Counter, key, () =>
    findMaxNumericSuffix(Model, field, prefixRegex),
  );
  const candidate = formatFn(seq);
  const exists = await Model.exists({ [field]: candidate });
  if (!exists) {
    return candidate;
  }

  // Counter was stale/below existing documents: fast-forward to max existing suffix and re-increment
  const maxExisting = await findMaxNumericSuffix(Model, field, prefixRegex);
  await Counter.findOneAndUpdate(
    { _id: key },
    { $max: { seq: maxExisting } },
    { upsert: true },
  );
  const updated = await Counter.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { new: true, upsert: true },
  );
  return formatFn(updated.seq);
}

/**
 * Generate atomic sequential Invoice Number: INV-YYYY-0001
 */
async function generateInvoiceNumber(
  Counter,
  Invoice,
  invoiceDate,
  timezone = "UTC",
) {
  const tz = getSafeTimezone(timezone);
  const ymd = formatDateYMDInTimezone(
    invoiceDate ? new Date(invoiceDate) : new Date(),
    tz,
  );
  const year = ymd.slice(0, 4);
  const key = `invoice_${year}`;

  return getUniqueSequence(
    Counter,
    key,
    Invoice,
    "invoiceNumber",
    `^INV-${year}-`,
    (seq) => `INV-${year}-${seq.toString().padStart(4, "0")}`,
  );
}

/**
 * Generate atomic IRD Gazette 2481/22 Tax Invoice Number: YYMMM_DEPT_SERIAL
 */
async function generateTaxInvoiceNumber(
  Counter,
  Invoice,
  settings,
  invoiceDate,
  timezone = "UTC",
) {
  const tz = getSafeTimezone(timezone);
  const ymd = formatDateYMDInTimezone(
    invoiceDate ? new Date(invoiceDate) : new Date(),
    tz,
  );
  const [yearStr, monthStr] = ymd.split("-");
  const monthIdx = Number(monthStr) - 1;
  const yy = yearStr.slice(-2);
  const mmm = MONTHS_UPPER[monthIdx] || "JAN";
  const dept = settings?.ird?.departmentCode || "BR01";
  const key = `tax_invoice_${yy}${mmm}_${dept}`;

  return getUniqueSequence(
    Counter,
    key,
    Invoice,
    "taxInvoiceNumber",
    `^${yy}${mmm}_${dept}_`,
    (seq) => `${yy}${mmm}_${dept}_${seq}`,
  );
}

/**
 * Generate atomic sequential Credit Note Number: CN-YYYY-0001
 */
async function generateCreditNoteNumber(
  Counter,
  Invoice,
  invoiceDate,
  timezone = "UTC",
) {
  const tz = getSafeTimezone(timezone);
  const ymd = formatDateYMDInTimezone(
    invoiceDate ? new Date(invoiceDate) : new Date(),
    tz,
  );
  const year = ymd.slice(0, 4);
  const key = `credit_note_${year}`;

  return getUniqueSequence(
    Counter,
    key,
    Invoice,
    "invoiceNumber",
    `^CN-${year}-`,
    (seq) => `CN-${year}-${seq.toString().padStart(4, "0")}`,
  );
}

/**
 * Generate atomic sequential Quotation Number: QT-YYYY-0001
 */
async function generateQuotationNumber(
  Counter,
  Quotation,
  quotationDate,
  timezone = "UTC",
) {
  const tz = getSafeTimezone(timezone);
  const ymd = formatDateYMDInTimezone(
    quotationDate ? new Date(quotationDate) : new Date(),
    tz,
  );
  const year = ymd.slice(0, 4);
  const key = `quotation_${year}`;

  return getUniqueSequence(
    Counter,
    key,
    Quotation,
    "quotationNumber",
    `^QT-${year}-`,
    (seq) => `QT-${year}-${seq.toString().padStart(4, "0")}`,
  );
}

/**
 * Generate atomic sequential Purchase Order Number: PO-YYYY-0001
 */
async function generatePONumber(
  Counter,
  PurchaseOrder,
  poDate,
  timezone = "UTC",
) {
  const tz = getSafeTimezone(timezone);
  const ymd = formatDateYMDInTimezone(
    poDate ? new Date(poDate) : new Date(),
    tz,
  );
  const year = ymd.slice(0, 4);
  const key = `po_${year}`;

  return getUniqueSequence(
    Counter,
    key,
    PurchaseOrder,
    "poNumber",
    `^PO-${year}-`,
    (seq) => `PO-${year}-${seq.toString().padStart(4, "0")}`,
  );
}

/**
 * Generate atomic sequential GRN Number: GRN-YYYY-0001
 */
async function generateGRNNumber(
  Counter,
  GoodsReceivedNote,
  receivedDate,
  timezone = "UTC",
) {
  const tz = getSafeTimezone(timezone);
  const ymd = formatDateYMDInTimezone(
    receivedDate ? new Date(receivedDate) : new Date(),
    tz,
  );
  const year = ymd.slice(0, 4);
  const key = `grn_${year}`;

  return getUniqueSequence(
    Counter,
    key,
    GoodsReceivedNote,
    "grnNumber",
    `^GRN-${year}-`,
    (seq) => `GRN-${year}-${seq.toString().padStart(4, "0")}`,
  );
}

module.exports = {
  findMaxNumericSuffix,
  getNextSequence,
  getUniqueSequence,
  generateInvoiceNumber,
  generateTaxInvoiceNumber,
  generateCreditNoteNumber,
  generateQuotationNumber,
  generatePONumber,
  generateGRNNumber,
};
