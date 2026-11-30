const mongoose = require("mongoose");
const { getTenantModels } = require("../models/tenantModels");
const {
  parseStartOfDay,
  parseEndOfDay,
  getTenantTimezone,
} = require("../utils/dateUtils");

const VALID_SALES_STATUSES = [
  "sent",
  "partially_paid",
  "paid",
  "overdue",
  "written-off",
];

const OUTSTANDING_STATUSES = ["sent", "partially_paid", "overdue"];

const EXCLUDED_PAYMENT_INVOICE_STATUSES = ["deleted", "cancelled", "refunded"];

/**
 * Validate an IANA timezone string, falling back to "UTC" if invalid.
 */
function getSafeTimezone(timezone) {
  if (!timezone || typeof timezone !== "string") return "UTC";
  try {
    Intl.DateTimeFormat(undefined, { timeZone: timezone });
    return timezone;
  } catch {
    return "UTC";
  }
}

/**
 * Load the tenant's base currency code from Settings (defaults to "USD").
 */
async function getBaseCurrencyCode(dbConnection) {
  try {
    const { Settings } = getTenantModels(dbConnection);
    const settings = await Settings.findOne().select("currency.code").lean();
    return settings?.currency?.code || "USD";
  } catch {
    return "USD";
  }
}

/**
 * Return the exchange rate multiplier to convert an invoice's amounts to base currency.
 * Invoices store exchangeRate.rate as: 1 foreign = rate baseCurrency.
 */
function getExchangeMultiplier(invoice, baseCurrencyCode = "USD") {
  const docCode = invoice?.currency?.code;
  const rate = Number(invoice?.exchangeRate?.rate);
  if (
    docCode &&
    baseCurrencyCode &&
    docCode.toUpperCase() !== baseCurrencyCode.toUpperCase() &&
    Number.isFinite(rate) &&
    rate > 0
  ) {
    return rate;
  }
  return 1;
}

/**
 * Convert a document amount to the store's base currency.
 */
function toBaseAmount(amount, invoice, baseCurrencyCode = "USD") {
  return (Number(amount) || 0) * getExchangeMultiplier(invoice, baseCurrencyCode);
}

/**
 * Build a MongoDB aggregation expression returning the exchange multiplier
 * for an invoice document (or a looked-up subdocument via prefix like "invoiceDoc.").
 */
function mongoBaseMultiplierExpr(baseCurrencyCode = "USD", prefix = "") {
  const codeField = `$${prefix}currency.code`;
  const rateField = `$${prefix}exchangeRate.rate`;
  const upperBase = (baseCurrencyCode || "USD").toUpperCase();

  return {
    $cond: {
      if: {
        $and: [
          { $ne: [{ $ifNull: [codeField, ""] }, ""] },
          { $ne: [{ $toUpper: { $ifNull: [codeField, ""] } }, upperBase] },
          { $gt: [{ $ifNull: [rateField, 0] }, 0] },
        ],
      },
      then: rateField,
      else: 1,
    },
  };
}

/**
 * Format a Date into "YYYY-MM-DD" in the given IANA timezone.
 */
function formatDateYMDInTimezone(date, timezone = "UTC") {
  const tz = getSafeTimezone(timezone);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const map = {};
  for (const p of parts) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  return `${map.year}-${map.month}-${map.day}`;
}

/**
 * Shift a "YYYY-MM-DD" date string using UTC calendar arithmetic (host-timezone safe).
 */
function shiftYMD(ymd, { days = 0, months = 0, setDay = null } = {}) {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + months, setDay !== null ? setDay : d + days));
  return dt.toISOString().slice(0, 10);
}

/**
 * Compute UTC start/end Date bounds for a dashboard period in the tenant's timezone.
 * Returns { start, end } (or {} for "all").
 */
function getPeriodRange(period, timezone = "UTC") {
  const tz = getSafeTimezone(timezone);
  const todayStr = formatDateYMDInTimezone(new Date(), tz);

  if (period === "7d") {
    const startStr = shiftYMD(todayStr, { days: -6 });
    return {
      start: parseStartOfDay(startStr, tz),
      end: parseEndOfDay(todayStr, tz),
      startStr,
      endStr: todayStr,
    };
  }
  if (period === "month") {
    const startStr = shiftYMD(todayStr, { days: -29 });
    return {
      start: parseStartOfDay(startStr, tz),
      end: parseEndOfDay(todayStr, tz),
      startStr,
      endStr: todayStr,
    };
  }
  if (period === "year") {
    const startStr = shiftYMD(todayStr, { months: -11, setDay: 1 });
    return {
      start: parseStartOfDay(startStr, tz),
      end: parseEndOfDay(todayStr, tz),
      startStr,
      endStr: todayStr,
    };
  }
  return {};
}

/**
 * Resolve optional YYYY-MM-DD startDate/endDate query params into UTC Date bounds.
 */
function resolveDateRange(startDate, endDate, timezone = "UTC") {
  const tz = getSafeTimezone(timezone);
  const range = {};
  if (startDate) range.start = parseStartOfDay(startDate, tz);
  if (endDate) range.end = parseEndOfDay(endDate, tz);
  return range;
}

/**
 * Map report timeframe to MongoDB $dateToString format.
 */
function getDateFormatForTimeframe(timeframe) {
  switch (timeframe) {
    case "daily":
      return "%Y-%m-%d";
    case "weekly":
      return "%Y-W%V";
    case "yearly":
      return "%Y";
    case "monthly":
    default:
      return "%Y-%m";
  }
}

/**
 * Build the base invoice match filter for valid accrual sales.
 */
function buildSalesInvoiceMatch(start, end) {
  const match = {
    status: { $in: VALID_SALES_STATUSES },
    invoiceType: { $ne: "proforma" },
  };
  if (start || end) {
    match.invoiceDate = {};
    if (start) match.invoiceDate.$gte = start;
    if (end) match.invoiceDate.$lte = end;
  }
  return match;
}

/**
 * Build date filter for Payment/Expense collections on `date`.
 */
function buildDateFieldFilter(start, end, field = "date") {
  if (!start && !end) return {};
  const range = {};
  if (start) range.$gte = start;
  if (end) range.$lte = end;
  return { [field]: range };
}

/**
 * Compute IFRS 15 / SLFRS 15 accrual sales, tax, bad debt, cash collected, expenses, and profit.
 */
async function getSalesSummary({ dbConnection, start, end, baseCurrencyCode }) {
  const { Invoice, Payment, Expense, SupplierPayment } =
    getTenantModels(dbConnection);
  const baseCode = baseCurrencyCode || (await getBaseCurrencyCode(dbConnection));
  const invMultiplier = mongoBaseMultiplierExpr(baseCode);
  const payInvMultiplier = mongoBaseMultiplierExpr(baseCode, "invoiceDoc.");

  const invoiceMatch = buildSalesInvoiceMatch(start, end);
  const dateFilter = buildDateFieldFilter(start, end, "date");

  const [invoiceStats, paymentStats, expenseStats, supplierPaymentStats] =
    await Promise.all([
    Invoice.aggregate([
      { $match: invoiceMatch },
      {
        $project: {
          mult: invMultiplier,
          sign: {
            $cond: [{ $eq: ["$invoiceType", "credit_note"] }, -1, 1],
          },
          isCreditNote: { $eq: ["$invoiceType", "credit_note"] },
          total: { $ifNull: ["$total", 0] },
          tax: { $ifNull: ["$tax", 0] },
          amountPaid: { $ifNull: ["$amountPaid", 0] },
          status: 1,
          cogsAmount: {
            $reduce: {
              input: { $ifNull: ["$items", []] },
              initialValue: 0,
              in: {
                $add: [
                  "$$value",
                  {
                    $multiply: [
                      { $ifNull: ["$$this.costPrice", 0] },
                      { $ifNull: ["$$this.quantity", 0] },
                    ],
                  },
                ],
              },
            },
          },
        },
      },
      {
        $project: {
          grossAmount: { $multiply: ["$total", "$mult", "$sign"] },
          taxAmount: { $multiply: ["$tax", "$mult", "$sign"] },
          netAmount: {
            $multiply: [{ $subtract: ["$total", "$tax"] }, "$mult", "$sign"],
          },
          cogsAmount: { $multiply: ["$cogsAmount", "$sign"] },
          creditNoteAmount: {
            $cond: [
              "$isCreditNote",
              { $multiply: [{ $subtract: ["$total", "$tax"] }, "$mult"] },
              0,
            ],
          },
          orderUnit: { $cond: ["$isCreditNote", 0, 1] },
          badDebtAmount: {
            $cond: {
              if: { $eq: ["$status", "written-off"] },
              then: {
                $multiply: [
                  { $max: [0, { $subtract: ["$total", "$amountPaid"] }] },
                  "$mult",
                ],
              },
              else: 0,
            },
          },
        },
      },
      {
        $group: {
          _id: null,
          grossSales: { $sum: "$grossAmount" },
          taxCollected: { $sum: "$taxAmount" },
          netSales: { $sum: "$netAmount" },
          cogs: { $sum: "$cogsAmount" },
          creditNotesTotal: { $sum: "$creditNoteAmount" },
          badDebt: { $sum: "$badDebtAmount" },
          orderCount: { $sum: "$orderUnit" },
        },
      },
    ]),
    Payment.aggregate([
      { $match: { status: "active", ...dateFilter } },
      {
        $lookup: {
          from: Invoice.collection.name,
          localField: "invoice",
          foreignField: "_id",
          as: "invoiceDoc",
        },
      },
      {
        $unwind: {
          path: "$invoiceDoc",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $match: {
          $or: [
            { invoiceDoc: { $exists: false } },
            { invoiceDoc: null },
            {
              "invoiceDoc.status": { $nin: EXCLUDED_PAYMENT_INVOICE_STATUSES },
              "invoiceDoc.invoiceType": { $ne: "proforma" },
            },
          ],
        },
      },
      {
        $group: {
          _id: null,
          cashCollected: {
            $sum: {
              $multiply: [{ $ifNull: ["$amount", 0] }, payInvMultiplier],
            },
          },
        },
      },
    ]),
    Expense.aggregate([
      { $match: { status: { $ne: "deleted" }, ...dateFilter } },
      {
        $group: {
          _id: null,
          grossExpenses: { $sum: { $ifNull: ["$amount", 0] } },
          inputTax: { $sum: { $ifNull: ["$taxAmount", 0] } },
        },
      },
    ]),
    SupplierPayment.aggregate([
      { $match: { status: "active", ...dateFilter } },
      {
        $group: {
          _id: null,
          supplierPaymentsPaid: { $sum: { $ifNull: ["$amount", 0] } },
        },
      },
    ]),
  ]);

  const inv = invoiceStats[0] || {};
  const grossSales = inv.grossSales || 0;
  const taxCollected = inv.taxCollected || 0;
  const netSales = inv.netSales || 0;
  const cogs = inv.cogs || 0;
  const creditNotesTotal = inv.creditNotesTotal || 0;
  const badDebt = inv.badDebt || 0;
  const orderCount = inv.orderCount || 0;
  const cashCollected = paymentStats[0]?.cashCollected || 0;
  const grossExpenses = expenseStats[0]?.grossExpenses || 0;
  const inputTax = expenseStats[0]?.inputTax || 0;
  const supplierPaymentsPaid =
    supplierPaymentStats[0]?.supplierPaymentsPaid || 0;
  const totalExpenses = grossExpenses - inputTax;
  const grossProfit = netSales - cogs;
  const grossMargin = netSales > 0 ? (grossProfit / netSales) * 100 : 0;

  return {
    grossSales,
    netSales,
    totalSales: netSales,
    taxCollected,
    inputTax,
    netTaxPayable: taxCollected - inputTax,
    cogs,
    creditNotesTotal,
    grossProfit,
    grossMargin,
    badDebt,
    orderCount,
    averageOrderValue: orderCount > 0 ? netSales / orderCount : 0,
    cashCollected,
    grossExpenses,
    totalExpenses,
    supplierPaymentsPaid,
    netProfit: grossProfit - totalExpenses - badDebt,
    netCashFlow: cashCollected - grossExpenses - supplierPaymentsPaid,
  };
}

/**
 * Aggregate time-series buckets for accrual sales, cash collected, expenses, and profit
 * using the tenant's IANA timezone.
 */
async function getSalesTimeSeries({
  dbConnection,
  timeframe = "monthly",
  start,
  end,
  timezone,
  baseCurrencyCode,
}) {
  const { Invoice, Payment, Expense } = getTenantModels(dbConnection);
  const tz = getSafeTimezone(timezone || (await getTenantTimezone(dbConnection)));
  const baseCode = baseCurrencyCode || (await getBaseCurrencyCode(dbConnection));
  const dateFormat = getDateFormatForTimeframe(timeframe);
  const invMultiplier = mongoBaseMultiplierExpr(baseCode);
  const payInvMultiplier = mongoBaseMultiplierExpr(baseCode, "invoiceDoc.");

  const invoiceMatch = buildSalesInvoiceMatch(start, end);
  const dateFilter = buildDateFieldFilter(start, end, "date");

  const [invoiceBuckets, paymentBuckets, expenseBuckets] = await Promise.all([
    Invoice.aggregate([
      { $match: invoiceMatch },
      {
        $project: {
          bucket: {
            $dateToString: { format: dateFormat, date: "$invoiceDate", timezone: tz },
          },
          mult: invMultiplier,
          sign: {
            $cond: [{ $eq: ["$invoiceType", "credit_note"] }, -1, 1],
          },
          isCreditNote: { $eq: ["$invoiceType", "credit_note"] },
          total: { $ifNull: ["$total", 0] },
          tax: { $ifNull: ["$tax", 0] },
          amountPaid: { $ifNull: ["$amountPaid", 0] },
          status: 1,
          cogsAmount: {
            $reduce: {
              input: { $ifNull: ["$items", []] },
              initialValue: 0,
              in: {
                $add: [
                  "$$value",
                  {
                    $multiply: [
                      { $ifNull: ["$$this.costPrice", 0] },
                      { $ifNull: ["$$this.quantity", 0] },
                    ],
                  },
                ],
              },
            },
          },
        },
      },
      {
        $group: {
          _id: "$bucket",
          grossSales: { $sum: { $multiply: ["$total", "$mult", "$sign"] } },
          taxCollected: { $sum: { $multiply: ["$tax", "$mult", "$sign"] } },
          netSales: {
            $sum: {
              $multiply: [{ $subtract: ["$total", "$tax"] }, "$mult", "$sign"],
            },
          },
          cogs: { $sum: { $multiply: ["$cogsAmount", "$sign"] } },
          badDebt: {
            $sum: {
              $cond: {
                if: { $eq: ["$status", "written-off"] },
                then: {
                  $multiply: [
                    { $max: [0, { $subtract: ["$total", "$amountPaid"] }] },
                    "$mult",
                  ],
                },
                else: 0,
              },
            },
          },
          orderCount: { $sum: { $cond: ["$isCreditNote", 0, 1] } },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Payment.aggregate([
      { $match: { status: "active", ...dateFilter } },
      {
        $lookup: {
          from: Invoice.collection.name,
          localField: "invoice",
          foreignField: "_id",
          as: "invoiceDoc",
        },
      },
      {
        $unwind: {
          path: "$invoiceDoc",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $match: {
          $or: [
            { invoiceDoc: { $exists: false } },
            { invoiceDoc: null },
            {
              "invoiceDoc.status": { $nin: EXCLUDED_PAYMENT_INVOICE_STATUSES },
              "invoiceDoc.invoiceType": { $ne: "proforma" },
            },
          ],
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: dateFormat, date: "$date", timezone: tz },
          },
          cashCollected: {
            $sum: {
              $multiply: [{ $ifNull: ["$amount", 0] }, payInvMultiplier],
            },
          },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Expense.aggregate([
      { $match: { status: { $ne: "deleted" }, ...dateFilter } },
      {
        $group: {
          _id: {
            $dateToString: { format: dateFormat, date: "$date", timezone: tz },
          },
          grossExpenses: { $sum: { $ifNull: ["$amount", 0] } },
          inputTax: { $sum: { $ifNull: ["$taxAmount", 0] } },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  const merged = {};
  const ensureBucket = (key) => {
    if (!merged[key]) {
      merged[key] = {
        name: key,
        grossSales: 0,
        netSales: 0,
        sales: 0,
        taxCollected: 0,
        cogs: 0,
        badDebt: 0,
        orderCount: 0,
        cashCollected: 0,
        grossExpenses: 0,
        inputTax: 0,
        expenses: 0,
      };
    }
    return merged[key];
  };

  for (const item of invoiceBuckets) {
    if (!item._id) continue;
    const b = ensureBucket(item._id);
    b.grossSales = item.grossSales || 0;
    b.netSales = item.netSales || 0;
    b.sales = item.netSales || 0;
    b.taxCollected = item.taxCollected || 0;
    b.cogs = item.cogs || 0;
    b.badDebt = item.badDebt || 0;
    b.orderCount = item.orderCount || 0;
  }

  for (const item of paymentBuckets) {
    if (!item._id) continue;
    const b = ensureBucket(item._id);
    b.cashCollected = item.cashCollected || 0;
  }

  for (const item of expenseBuckets) {
    if (!item._id) continue;
    const b = ensureBucket(item._id);
    b.grossExpenses = item.grossExpenses || 0;
    b.inputTax = item.inputTax || 0;
    b.expenses = (item.grossExpenses || 0) - (item.inputTax || 0);
  }

  return Object.values(merged)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((item) => ({
      ...item,
      grossProfit: item.netSales - item.cogs,
      profit: item.netSales - item.cogs - item.expenses - item.badDebt,
      cashFlow: item.cashCollected - item.grossExpenses,
    }));
}

/**
 * Fetch finalized sales invoices for the period, enriched with base-currency values.
 */
async function getSalesInvoicesList({ dbConnection, start, end, baseCurrencyCode }) {
  const { Invoice } = getTenantModels(dbConnection);
  const baseCode = baseCurrencyCode || (await getBaseCurrencyCode(dbConnection));
  const match = buildSalesInvoiceMatch(start, end);

  const invoices = await Invoice.find(match)
    .sort({ invoiceDate: -1 })
    .populate("customer", "firstName lastName billing email")
    .lean();

  return invoices.map((inv) => {
    const mult = getExchangeMultiplier(inv, baseCode);
    const sign = inv.invoiceType === "credit_note" ? -1 : 1;
    const total = Number(inv.total) || 0;
    const tax = Number(inv.tax) || 0;
    const amountPaid = Number(inv.amountPaid) || 0;
    const netSales = (total - tax) * sign;
    const balanceDue =
      inv.isWrittenOff || inv.invoiceType === "credit_note"
        ? 0
        : Math.max(0, total - amountPaid);

    return {
      ...inv,
      netSales,
      baseSubtotal: (Number(inv.subtotal) || 0) * mult * sign,
      baseTax: tax * mult * sign,
      baseNetSales: netSales * mult,
      baseTotal: total * mult * sign,
      baseAmountPaid: amountPaid * mult * sign,
      baseBalanceDue: balanceDue * mult,
      exchangeMultiplier: mult,
    };
  });
}

/**
 * Aggregate product sales breakdown from valid sales invoices in the period (base currency).
 */
async function getProductBreakdown({ dbConnection, start, end, baseCurrencyCode }) {
  const { Invoice } = getTenantModels(dbConnection);
  const baseCode = baseCurrencyCode || (await getBaseCurrencyCode(dbConnection));
  const invMultiplier = mongoBaseMultiplierExpr(baseCode);
  const match = buildSalesInvoiceMatch(start, end);

  return Invoice.aggregate([
    { $match: match },
    {
      $addFields: {
        mult: invMultiplier,
        sign: { $cond: [{ $eq: ["$invoiceType", "credit_note"] }, -1, 1] },
      },
    },
    { $unwind: "$items" },
    {
      $group: {
        _id: { $ifNull: ["$items.product", "$items.name"] },
        name: { $first: "$items.name" },
        sku: { $first: "$items.sku" },
        quantity: {
          $sum: { $multiply: [{ $ifNull: ["$items.quantity", 0] }, "$sign"] },
        },
        revenue: {
          $sum: {
            $multiply: [{ $ifNull: ["$items.total", 0] }, "$mult", "$sign"],
          },
        },
        avgPrice: {
          $avg: { $multiply: [{ $ifNull: ["$items.price", 0] }, "$mult"] },
        },
      },
    },
    { $sort: { quantity: -1 } },
  ]);
}

/**
 * Fetch active payments in the period (excluding cancelled/deleted/refunded/proforma invoices),
 * enriched with baseAmount.
 */
async function getPaymentsList({ dbConnection, start, end, baseCurrencyCode }) {
  const { Payment } = getTenantModels(dbConnection);
  const baseCode = baseCurrencyCode || (await getBaseCurrencyCode(dbConnection));
  const dateFilter = buildDateFieldFilter(start, end, "date");

  const payments = await Payment.find({ status: "active", ...dateFilter })
    .sort({ date: -1 })
    .populate("customer", "firstName lastName billing")
    .populate("invoice", "invoiceNumber status invoiceType currency exchangeRate")
    .lean();

  return payments
    .filter((p) => {
      if (!p.invoice) return true;
      if (EXCLUDED_PAYMENT_INVOICE_STATUSES.includes(p.invoice.status)) return false;
      if (p.invoice.invoiceType === "proforma") return false;
      return true;
    })
    .map((p) => ({
      ...p,
      baseAmount: toBaseAmount(p.amount, p.invoice, baseCode),
    }));
}

/**
 * Fetch expenses in the period sorted by date descending.
 */
async function getExpensesList({ dbConnection, start, end }) {
  const { Expense } = getTenantModels(dbConnection);
  const dateFilter = buildDateFieldFilter(start, end, "date");
  return Expense.find({ status: { $ne: "deleted" }, ...dateFilter })
    .sort({ date: -1 })
    .lean();
}

/**
 * Build the Accounts Receivable (Outstanding Invoices) report.
 * Excludes drafts, proforma invoices, written-off, cancelled, deleted, refunded, and zero-balance invoices.
 */
async function getOutstandingReport({
  dbConnection,
  startDate,
  endDate,
  customer,
  status,
  search,
  page,
  limit,
  pageNumber,
  pageSize,
} = {}) {
  const { Invoice } = getTenantModels(dbConnection);
  const timezone = getSafeTimezone(await getTenantTimezone(dbConnection));
  const baseCode = await getBaseCurrencyCode(dbConnection);

  const filter = {
    invoiceType: { $nin: ["proforma", "credit_note"] },
    status:
      status && OUTSTANDING_STATUSES.includes(status)
        ? status
        : { $in: OUTSTANDING_STATUSES },
  };

  if (customer && customer !== "all") {
    if (mongoose.Types.ObjectId.isValid(customer)) {
      filter.customer = new mongoose.Types.ObjectId(customer);
    } else {
      filter.customer = customer;
    }
  }

  if (startDate || endDate) {
    filter.invoiceDate = {};
    if (startDate) filter.invoiceDate.$gte = parseStartOfDay(startDate, timezone);
    if (endDate) filter.invoiceDate.$lte = parseEndOfDay(endDate, timezone);
  }

  const invoices = await Invoice.find(filter)
    .populate("customer", "firstName lastName email billing")
    .sort({ dueDate: 1 })
    .lean();

  const todayStr = formatDateYMDInTimezone(new Date(), timezone);
  const startOfToday = parseStartOfDay(todayStr, timezone);

  const enriched = [];
  for (const inv of invoices) {
    const total = Number(inv.total) || 0;
    const amountPaid = Number(inv.amountPaid) || 0;
    const balanceDue = Math.max(0, total - amountPaid);
    if (balanceDue <= 0) continue;

    const dueDateVal = inv.dueDate ? new Date(inv.dueDate) : null;
    const isPastDue = dueDateVal && dueDateVal < startOfToday;
    const daysOverdue = isPastDue
      ? Math.max(1, Math.ceil((startOfToday - dueDateVal) / (1000 * 60 * 60 * 24)))
      : 0;

    const mult = getExchangeMultiplier(inv, baseCode);

    enriched.push({
      _id: inv._id,
      invoiceNumber: inv.invoiceNumber,
      taxInvoiceNumber: inv.taxInvoiceNumber,
      customer: inv.customer,
      customerInfo: inv.customerInfo,
      invoiceDate: inv.invoiceDate,
      dueDate: inv.dueDate,
      total,
      amountPaid,
      balanceDue,
      baseTotal: total * mult,
      baseAmountPaid: amountPaid * mult,
      baseBalanceDue: balanceDue * mult,
      status: inv.status,
      daysOverdue,
      currency: inv.currency,
      exchangeRate: inv.exchangeRate,
    });
  }

  // Apply search filter BEFORE summary and customer aggregation so KPIs match filtered view
  let filteredInvoices = enriched;
  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    filteredInvoices = enriched.filter((inv) => {
      const invNo = (inv.invoiceNumber || "").toLowerCase();
      const taxInvNo = (inv.taxInvoiceNumber || "").toLowerCase();
      const custName = (
        inv.customer
          ? `${inv.customer.firstName || ""} ${inv.customer.lastName || ""} ${inv.customer.billing?.company || ""}`
          : `${inv.customerInfo?.firstName || ""} ${inv.customerInfo?.lastName || ""} ${inv.customerInfo?.company || ""}`
      ).toLowerCase();
      const custEmail = (
        inv.customer?.email ||
        inv.customerInfo?.email ||
        ""
      ).toLowerCase();
      return (
        invNo.includes(q) ||
        taxInvNo.includes(q) ||
        custName.includes(q) ||
        custEmail.includes(q)
      );
    });
  }

  const customerMap = {};
  for (const inv of filteredInvoices) {
    const custId = inv.customer?._id?.toString() || "unknown";
    const custName = inv.customer
      ? `${inv.customer.firstName || ""} ${inv.customer.lastName || ""}`.trim() ||
        inv.customer.billing?.company ||
        inv.customerInfo?.company ||
        "Unknown"
      : inv.customerInfo?.firstName
        ? `${inv.customerInfo.firstName} ${inv.customerInfo.lastName || ""}`.trim()
        : inv.customerInfo?.company || "Unknown";

    if (!customerMap[custId]) {
      customerMap[custId] = {
        customerId: custId,
        customerName: custName,
        email: inv.customer?.email || inv.customerInfo?.email || "",
        totalOutstanding: 0,
        invoiceCount: 0,
        overdueCount: 0,
      };
    }
    customerMap[custId].totalOutstanding += inv.baseBalanceDue;
    customerMap[custId].invoiceCount += 1;
    if (inv.status === "overdue" || inv.daysOverdue > 0) {
      customerMap[custId].overdueCount += 1;
    }
  }

  const customerSummary = Object.values(customerMap).sort(
    (a, b) => b.totalOutstanding - a.totalOutstanding,
  );

  let totalOutstanding = 0;
  let totalInvoiced = 0;
  let totalCollected = 0;
  let overdueOutstanding = 0;
  let overdueCount = 0;
  let partiallyPaidCount = 0;
  const agingBuckets = {
    current: { amount: 0, count: 0 },
    days1to30: { amount: 0, count: 0 },
    days31to60: { amount: 0, count: 0 },
    days61to90: { amount: 0, count: 0 },
    days90Plus: { amount: 0, count: 0 },
  };

  for (const inv of filteredInvoices) {
    totalOutstanding += inv.baseBalanceDue;
    totalInvoiced += inv.baseTotal;
    totalCollected += inv.baseAmountPaid;
    const isOverdue = inv.status === "overdue" || inv.daysOverdue > 0;
    if (isOverdue) {
      overdueCount += 1;
      overdueOutstanding += inv.baseBalanceDue;
    }
    if (inv.status === "partially_paid") {
      partiallyPaidCount += 1;
    }

    const d = inv.daysOverdue || 0;
    let bucketKey = "current";
    if (d > 90) bucketKey = "days90Plus";
    else if (d > 60) bucketKey = "days61to90";
    else if (d > 30) bucketKey = "days31to60";
    else if (d > 0) bucketKey = "days1to30";

    agingBuckets[bucketKey].amount += inv.baseBalanceDue;
    agingBuckets[bucketKey].count += 1;
  }

  const isPaginated =
    page !== undefined ||
    pageNumber !== undefined ||
    limit !== undefined ||
    pageSize !== undefined;

  let pagedInvoices = filteredInvoices;
  let currentPage = 1;
  let perPage = filteredInvoices.length || 15;
  let totalPages = 1;

  if (isPaginated) {
    currentPage = Math.max(1, Number(page || pageNumber) || 1);
    perPage = Math.max(1, Number(limit || pageSize) || 15);
    totalPages = Math.ceil(filteredInvoices.length / perPage) || 1;
    pagedInvoices = filteredInvoices.slice(
      (currentPage - 1) * perPage,
      currentPage * perPage,
    );
  }

  return {
    invoices: pagedInvoices,
    allInvoices: filteredInvoices,
    totalInvoices: filteredInvoices.length,
    total: filteredInvoices.length,
    page: currentPage,
    pages: totalPages,
    limit: perPage,
    customerSummary,
    agingBuckets,
    summary: {
      totalOutstanding,
      totalInvoiced,
      totalCollected,
      overdueOutstanding,
      overdueCount,
      partiallyPaidCount,
      customersWithDebt: customerSummary.length,
      totalInvoices: filteredInvoices.length,
    },
  };
}

/**
 * Build the IRD-ready VAT / Tax Summary report (Output VAT vs Input VAT and Tax Invoice Register).
 */
async function getTaxReport({ dbConnection, start, end, baseCurrencyCode }) {
  const baseCode = baseCurrencyCode || (await getBaseCurrencyCode(dbConnection));
  const [invoices, expenses] = await Promise.all([
    getSalesInvoicesList({ dbConnection, start, end, baseCurrencyCode: baseCode }),
    getExpensesList({ dbConnection, start, end }),
  ]);

  let taxableSales = 0;
  let nonTaxableSales = 0;
  let outputTax = 0;
  let creditNoteTax = 0;
  let taxInvoiceCount = 0;
  let creditNoteCount = 0;

  const taxInvoices = invoices.map((inv) => {
    const netSales = inv.baseNetSales || 0;
    const tax = inv.baseTax || 0;
    const total = inv.baseTotal || 0;
    const isCreditNote = inv.invoiceType === "credit_note";

    if ((inv.tax || 0) > 0) {
      taxableSales += netSales;
    } else {
      nonTaxableSales += netSales;
    }
    outputTax += tax;

    if (isCreditNote) {
      creditNoteCount += 1;
      creditNoteTax += Math.abs(tax);
    } else {
      taxInvoiceCount += 1;
    }

    const customerName = inv.customer
      ? `${inv.customer.firstName || ""} ${inv.customer.lastName || ""}`.trim() ||
        inv.customer.billing?.company ||
        inv.customerInfo?.company ||
        "N/A"
      : inv.customerInfo?.company ||
        `${inv.customerInfo?.firstName || ""} ${inv.customerInfo?.lastName || ""}`.trim() ||
        "N/A";

    return {
      _id: inv._id,
      invoiceDate: inv.invoiceDate,
      invoiceNumber: inv.invoiceNumber,
      taxInvoiceNumber: inv.taxInvoiceNumber || "",
      invoiceType: inv.invoiceType || "tax",
      status: inv.status,
      customerName,
      customerTin: inv.customerInfo?.taxNumber || "",
      placeOfSupply: inv.placeOfSupply || "",
      netSales,
      tax,
      total,
    };
  });

  const inputTax = expenses.reduce(
    (sum, e) => sum + (Number(e.taxAmount) || 0),
    0,
  );

  return {
    summary: {
      taxableSales,
      nonTaxableSales,
      totalNetSales: taxableSales + nonTaxableSales,
      outputTax,
      creditNoteTax,
      inputTax,
      netTaxPayable: outputTax - inputTax,
      taxInvoiceCount,
      creditNoteCount,
    },
    taxInvoices,
  };
}

/**
 * Compute Supplier Payables & GRN aging report from confirmed GoodsReceivedNotes.
 */
async function getSupplierPayablesReport({
  dbConnection,
  start,
  end,
  vendorId,
}) {
  const { GoodsReceivedNote, SupplierPayment } = getTenantModels(dbConnection);
  const filter = { status: "confirmed" };
  const vendorFilter =
    vendorId && vendorId !== "all" ? { vendor: vendorId } : {};

  if (start || end) {
    filter.receivedDate = {};
    if (start) filter.receivedDate.$gte = start;
    if (end) filter.receivedDate.$lte = end;
  }
  if (vendorId && vendorId !== "all") {
    filter.vendor = vendorId;
  }

  const [grns, poAdvancePayments, allConfirmedPOGRNs] = await Promise.all([
    GoodsReceivedNote.find(filter)
      .populate("vendor", "name email phone contactPerson")
      .populate("purchaseOrder", "poNumber")
      .sort({ dueDate: 1, receivedDate: -1 })
      .lean(),
    SupplierPayment.find({
      status: "active",
      grn: null,
      purchaseOrder: { $ne: null },
      ...vendorFilter,
    })
      .select("amount")
      .lean(),
    GoodsReceivedNote.find({
      status: "confirmed",
      purchaseOrder: { $ne: null },
      ...vendorFilter,
    })
      .select("advanceApplied")
      .lean(),
  ]);

  const totalPOAdvances = poAdvancePayments.reduce(
    (sum, p) => sum + (Number(p.amount) || 0),
    0,
  );
  const totalAppliedAdvances = allConfirmedPOGRNs.reduce(
    (sum, g) => sum + (Number(g.advanceApplied) || 0),
    0,
  );
  const unappliedAdvancePayments = Math.max(
    0,
    Math.round((totalPOAdvances - totalAppliedAdvances) * 100) / 100,
  );

  const now = new Date();
  let totalBilled = 0;
  let totalPaid = 0;
  let totalOutstanding = 0;
  let overdueAmount = 0;
  let overdueCount = 0;
  let unpaidCount = 0;
  let partiallyPaidCount = 0;
  let paidCount = 0;

  const vendorMap = new Map();

  for (const g of grns) {
    const total = Number(g.total) || 0;
    const paid = Number(g.amountPaid) || 0;
    const balance =
      g.balanceDue !== undefined ? Number(g.balanceDue) || 0 : Math.max(0, total - paid);
    const isOverdue = balance > 0 && g.dueDate && new Date(g.dueDate) < now;

    totalBilled += total;
    totalPaid += paid;
    totalOutstanding += balance;

    if (isOverdue) {
      overdueAmount += balance;
      overdueCount += 1;
    }

    if (g.paymentStatus === "paid") paidCount += 1;
    else if (g.paymentStatus === "partially_paid") partiallyPaidCount += 1;
    else unpaidCount += 1;

    const vId = g.vendor?._id ? String(g.vendor._id) : String(g.vendor || "unknown");
    const vName = g.vendor?.name || g.vendorInfo?.name || "Unknown Vendor";
    if (!vendorMap.has(vId)) {
      vendorMap.set(vId, {
        vendorId: vId,
        vendorName: vName,
        grnCount: 0,
        totalBilled: 0,
        totalPaid: 0,
        balanceDue: 0,
        overdueAmount: 0,
      });
    }
    const entry = vendorMap.get(vId);
    entry.grnCount += 1;
    entry.totalBilled += total;
    entry.totalPaid += paid;
    entry.balanceDue += balance;
    if (isOverdue) entry.overdueAmount += balance;
  }

  const vendorBreakdown = Array.from(vendorMap.values()).sort(
    (a, b) => b.balanceDue - a.balanceDue || b.totalBilled - a.totalBilled,
  );

  return {
    summary: {
      totalBilled,
      totalPaid,
      totalOutstanding,
      advancePaid: unappliedAdvancePayments,
      unappliedAdvancePayments,
      overdueAmount,
      overdueCount,
      unpaidCount,
      partiallyPaidCount,
      paidCount,
      grnCount: grns.length,
    },
    vendorBreakdown,
    grns,
  };
}

module.exports = {
  VALID_SALES_STATUSES,
  OUTSTANDING_STATUSES,
  EXCLUDED_PAYMENT_INVOICE_STATUSES,
  getSafeTimezone,
  getBaseCurrencyCode,
  getExchangeMultiplier,
  toBaseAmount,
  mongoBaseMultiplierExpr,
  formatDateYMDInTimezone,
  shiftYMD,
  getPeriodRange,
  resolveDateRange,
  getDateFormatForTimeframe,
  getSalesSummary,
  getSalesTimeSeries,
  getSalesInvoicesList,
  getProductBreakdown,
  getPaymentsList,
  getExpensesList,
  getOutstandingReport,
  getTaxReport,
  getSupplierPayablesReport,
};
