const { getTenantModels } = require("../models/tenantModels");
const { getTenantTimezone } = require("../utils/dateUtils");
const {
  getSafeTimezone,
  resolveDateRange,
  getSalesSummary,
  getSalesTimeSeries,
  getSalesInvoicesList,
  getProductBreakdown,
  getPaymentsList,
  getExpensesList,
  getOutstandingReport,
} = require("../services/reportingService");
const {
  generateInvoicePDF,
  generateQuotationPDF,
  generateSalesReportPDF,
  generateProfitLossReportPDF,
  generateOutstandingReportPDF,
} = require("../services/pdfService");

// @desc    Generate and stream Invoice PDF
// @route   POST /api/pdf/invoice/:id
// @access  Private
const getInvoicePDF = async (req, res) => {
  try {
    const { Invoice, Settings } = getTenantModels(req.dbConnection);
    const invoice = await Invoice.findById(req.params.id)
      .populate("customer")
      .populate("items.product")
      .lean();
    if (!invoice) {
      return res.status(404).json({ message: "Invoice not found" });
    }

    // Ensure invoiceType defaults to "tax" if missing
    if (!invoice.invoiceType) invoice.invoiceType = "tax";

    const settings = await Settings.findOne();

    const pdfBuffer = await generateInvoicePDF(invoice, settings);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${invoice.invoiceNumber}.pdf"`,
    );
    res.setHeader("Content-Length", pdfBuffer.length);

    res.send(pdfBuffer);
  } catch (error) {
    console.error("Error generating invoice PDF:", error);
    res.status(500).json({ message: error.message });
  }
};

// @desc    Generate and stream Quotation PDF
// @route   POST /api/pdf/quotation/:id
// @access  Private
const getQuotationPDF = async (req, res) => {
  try {
    const { Quotation, Settings } = getTenantModels(req.dbConnection);
    const quotation = await Quotation.findById(req.params.id)
      .populate("customer")
      .populate("items.product");
    if (!quotation) {
      return res.status(404).json({ message: "Quotation not found" });
    }

    const settings = await Settings.findOne();

    const pdfBuffer = await generateQuotationPDF(quotation, settings);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${quotation.quotationNumber}.pdf"`,
    );
    res.setHeader("Content-Length", pdfBuffer.length);

    res.send(pdfBuffer);
  } catch (error) {
    console.error("Error generating quotation PDF:", error);
    res.status(500).json({ message: error.message });
  }
};

// @desc    Generate and stream Sales Report PDF
// @route   POST /api/pdf/sales-report
// @access  Private
const getSalesReportPDF = async (req, res) => {
  try {
    const { Settings } = getTenantModels(req.dbConnection);
    const {
      timeframe = "monthly",
      startDate,
      endDate,
    } = { ...req.query, ...req.body };

    const timezone = getSafeTimezone(await getTenantTimezone(req.dbConnection));
    const { start, end } = resolveDateRange(startDate, endDate, timezone);

    const [summary, reportData, salesList, productBreakdown, settings] =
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
        Settings.findOne(),
      ]);

    const pdfBuffer = await generateSalesReportPDF(
      reportData,
      salesList,
      {
        totalSales: summary.netSales,
        netSales: summary.netSales,
        grossSales: summary.grossSales,
        taxCollected: summary.taxCollected,
        cashCollected: summary.cashCollected,
        orderCount: summary.orderCount,
        averageOrderValue: summary.averageOrderValue,
      },
      settings,
      timeframe,
      { startDate, endDate },
      productBreakdown,
    );

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="Sales_Report_${timeframe}.pdf"`,
    );
    res.send(pdfBuffer);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Generate and stream Profit & Loss Report PDF
// @route   POST /api/pdf/profit-loss-report
// @access  Private
const getProfitLossReportPDF = async (req, res) => {
  try {
    const { Settings } = getTenantModels(req.dbConnection);
    const {
      timeframe = "monthly",
      startDate,
      endDate,
    } = { ...req.query, ...req.body };

    const timezone = getSafeTimezone(await getTenantTimezone(req.dbConnection));
    const { start, end } = resolveDateRange(startDate, endDate, timezone);

    const [summary, chartData, payments, expenses, settings] =
      await Promise.all([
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
        Settings.findOne(),
      ]);

    const stats = {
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
      badDebt: summary.badDebt,
      netProfit: summary.netProfit,
      cashCollected: summary.cashCollected,
      netCashFlow: summary.netCashFlow,
    };

    const pdfBuffer = await generateProfitLossReportPDF(
      chartData,
      payments,
      expenses,
      stats,
      settings,
      timeframe,
      { startDate, endDate },
    );

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="Profit_Loss_Report_${timeframe}.pdf"`,
    );
    res.send(pdfBuffer);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Generate and stream Outstanding Invoices Report PDF
// @route   POST /api/pdf/outstanding-report
// @access  Private
const getOutstandingReportPDF = async (req, res) => {
  try {
    const { Settings } = getTenantModels(req.dbConnection);
    const { startDate, endDate, status, customer } = {
      ...req.query,
      ...req.body,
    };

    const [report, settings] = await Promise.all([
      getOutstandingReport({
        dbConnection: req.dbConnection,
        startDate,
        endDate,
        status,
        customer,
      }),
      Settings.findOne(),
    ]);

    const pdfBuffer = await generateOutstandingReportPDF(
      report.allInvoices,
      report.customerSummary,
      report.summary,
      settings,
      { startDate, endDate },
    );

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="Outstanding_Invoices_Report.pdf"`,
    );
    res.send(pdfBuffer);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  getInvoicePDF,
  getQuotationPDF,
  getSalesReportPDF,
  getProfitLossReportPDF,
  getOutstandingReportPDF,
};
