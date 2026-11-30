const { getTenantModels } = require("../models/tenantModels");
const { getTenantTimezone } = require("../utils/dateUtils");
const {
  VALID_SALES_STATUSES,
  getSafeTimezone,
  resolveDateRange,
  getSalesSummary,
  getSalesTimeSeries,
  getSalesInvoicesList,
  getProductBreakdown,
  getPaymentsList,
  getExpensesList,
  getOutstandingReport,
  getTaxReport,
  getSupplierPayablesReport,
} = require("../services/reportingService");

// @desc    Get Dashboard Stats (Reports Summary)
// @route   GET /api/reports/dashboard
// @access  Private
const getDashboardStats = async (req, res) => {
  try {
    if (!req.dbConnection) {
      return res.status(500).json({ message: "No Database Connection" });
    }

    const { Invoice } = getTenantModels(req.dbConnection);
    const { startDate, endDate } = req.query;

    const timezone = getSafeTimezone(await getTenantTimezone(req.dbConnection));
    const { start, end } = resolveDateRange(startDate, endDate, timezone);

    const [summary, outstanding, recentInvoices] = await Promise.all([
      getSalesSummary({ dbConnection: req.dbConnection, start, end }),
      getOutstandingReport({ dbConnection: req.dbConnection }),
      Invoice.find({
        status: { $in: VALID_SALES_STATUSES },
        invoiceType: { $ne: "proforma" },
      })
        .sort({ invoiceDate: -1 })
        .limit(5)
        .populate("customer", "firstName lastName billing"),
    ]);

    res.json({
      totalSales: summary.netSales,
      netSales: summary.netSales,
      grossSales: summary.grossSales,
      taxCollected: summary.taxCollected,
      cashCollected: summary.cashCollected,
      badDebt: summary.badDebt,
      orderCount: summary.orderCount,
      averageOrderValue: summary.averageOrderValue,
      totalExpenses: summary.totalExpenses,
      netProfit: summary.netProfit,
      netCashFlow: summary.netCashFlow,
      totalOutstanding: outstanding.summary.totalOutstanding,
      recentInvoices,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get Sales Report (Flexible Timeframe)
// @route   GET /api/reports/sales
// @access  Private
const getSalesReport = async (req, res) => {
  try {
    const { timeframe = "monthly", startDate, endDate } = req.query;
    const timezone = getSafeTimezone(await getTenantTimezone(req.dbConnection));
    const { start, end } = resolveDateRange(startDate, endDate, timezone);

    const [summary, chartData, salesList, productBreakdown, outstanding] =
      await Promise.all([
        getSalesSummary({ dbConnection: req.dbConnection, start, end }),
        getSalesTimeSeries({
          dbConnection: req.dbConnection,
          timeframe,
          start,
          end,
          timezone,
        }),
        getSalesInvoicesList({ dbConnection: req.dbConnection, start, end }),
        getProductBreakdown({ dbConnection: req.dbConnection, start, end }),
        getOutstandingReport({ dbConnection: req.dbConnection }),
      ]);

    res.json({
      summary: {
        ...summary,
        totalSales: summary.netSales,
        totalOutstanding: outstanding.summary.totalOutstanding,
      },
      chartData,
      salesList,
      orderCount: summary.orderCount,
      productBreakdown,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get Profit & Loss Detailed Report
// @route   GET /api/reports/profit-loss
// @access  Private
const getProfitLossReport = async (req, res) => {
  try {
    const { timeframe = "monthly", startDate, endDate } = req.query;
    const timezone = getSafeTimezone(await getTenantTimezone(req.dbConnection));
    const { start, end } = resolveDateRange(startDate, endDate, timezone);

    const [summary, chartData, payments, expenses] = await Promise.all([
      getSalesSummary({ dbConnection: req.dbConnection, start, end }),
      getSalesTimeSeries({
        dbConnection: req.dbConnection,
        timeframe,
        start,
        end,
        timezone,
      }),
      getPaymentsList({ dbConnection: req.dbConnection, start, end }),
      getExpensesList({ dbConnection: req.dbConnection, start, end }),
    ]);

    res.json({
      chartData,
      payments,
      expenses,
      summary: {
        totalSales: summary.netSales,
        netSales: summary.netSales,
        grossSales: summary.grossSales,
        taxCollected: summary.taxCollected,
        inputTax: summary.inputTax,
        netTaxPayable: summary.netTaxPayable,
        cogs: summary.cogs,
        grossProfit: summary.grossProfit,
        grossMargin: summary.grossMargin,
        totalExpenses: summary.totalExpenses,
        grossExpenses: summary.grossExpenses,
        supplierPaymentsPaid: summary.supplierPaymentsPaid,
        badDebt: summary.badDebt,
        netProfit: summary.netProfit,
        cashCollected: summary.cashCollected,
        netCashFlow: summary.netCashFlow,
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get Outstanding Invoices Summary
// @route   GET /api/reports/outstanding
// @access  Private
const getOutstandingSummary = async (req, res) => {
  try {
    const {
      startDate,
      endDate,
      customer,
      status,
      search,
      page,
      limit,
      pageNumber,
      pageSize,
    } = req.query;

    const result = await getOutstandingReport({
      dbConnection: req.dbConnection,
      startDate,
      endDate,
      customer,
      status,
      search,
      page,
      limit,
      pageNumber,
      pageSize,
    });

    res.json(result);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get IRD VAT / Tax Summary Report
// @route   GET /api/reports/tax
// @access  Private
const getTaxSummaryReport = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    const timezone = getSafeTimezone(await getTenantTimezone(req.dbConnection));
    const { start, end } = resolveDateRange(startDate, endDate, timezone);

    const result = await getTaxReport({
      dbConnection: req.dbConnection,
      start,
      end,
    });

    res.json(result);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get Supplier Payables Report
// @route   GET /api/reports/payables
// @access  Private
const getPayablesReport = async (req, res) => {
  try {
    const { startDate, endDate, vendor } = req.query;
    const timezone = getSafeTimezone(await getTenantTimezone(req.dbConnection));
    const { start, end } = resolveDateRange(startDate, endDate, timezone);

    const result = await getSupplierPayablesReport({
      dbConnection: req.dbConnection,
      start,
      end,
      vendorId: vendor,
    });

    res.json(result);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  getDashboardStats,
  getSalesReport,
  getProfitLossReport,
  getOutstandingSummary,
  getTaxSummaryReport,
  getPayablesReport,
};
