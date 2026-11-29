const { parseStartOfDay, parseEndOfDay } = require("./dateUtils");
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

  const seq = await getNextSequence(Counter, key, async () => {
    return Invoice.countDocuments({
      invoiceNumber: { $regex: `^INV-${year}-` },
    });
  });

  return `INV-${year}-${seq.toString().padStart(4, "0")}`;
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
  const yearNum = Number(yearStr);
  const monthIdx = Number(monthStr) - 1;
  const yy = yearStr.slice(-2);
  const mmm = MONTHS_UPPER[monthIdx] || "JAN";
  const dept = settings?.ird?.departmentCode || "BR01";
  const key = `tax_invoice_${yy}${mmm}_${dept}`;

  const startOfMonth = parseStartOfDay(`${yearStr}-${monthStr}-01`, tz);
  const lastDay = new Date(Date.UTC(yearNum, monthIdx + 1, 0))
    .toISOString()
    .slice(0, 10);
  const endOfMonth = parseEndOfDay(lastDay, tz);

  const seq = await getNextSequence(Counter, key, async () => {
    return Invoice.countDocuments({
      status: { $nin: ["draft", "deleted"] },
      invoiceType: { $ne: "proforma" },
      taxInvoiceNumber: { $ne: "" },
      $or: [
        { taxInvoiceNumber: { $regex: `^${yy}${mmm}_${dept}_` } },
        { invoiceDate: { $gte: startOfMonth, $lte: endOfMonth } },
      ],
    });
  });

  return `${yy}${mmm}_${dept}_${seq}`;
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

  const seq = await getNextSequence(Counter, key, async () => {
    return Invoice.countDocuments({
      invoiceNumber: { $regex: `^CN-${year}-` },
    });
  });

  return `CN-${year}-${seq.toString().padStart(4, "0")}`;
}

module.exports = {
  getNextSequence,
  generateInvoiceNumber,
  generateTaxInvoiceNumber,
  generateCreditNoteNumber,
};
