import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import apiClient from "../api/apiClient";
import { Link } from "react-router-dom";
import { ENDPOINTS } from "../config/api";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { useSelector } from "react-redux";
import { formatCurrency, formatCompactCurrency } from "../utils/currency";
import { formatDate } from "../utils/date";
import { Download, Filter } from "lucide-react";
import DateInput from "../components/DateInput";
import ExportMenu from "../components/ExportMenu";
import toast from "react-hot-toast";

const formatYMDLocal = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const getPresetRange = (preset) => {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();

  switch (preset) {
    case "this_month":
      return {
        startDate: formatYMDLocal(new Date(y, m, 1)),
        endDate: formatYMDLocal(now),
      };
    case "last_month":
      return {
        startDate: formatYMDLocal(new Date(y, m - 1, 1)),
        endDate: formatYMDLocal(new Date(y, m, 0)),
      };
    case "this_quarter": {
      const qStartMonth = Math.floor(m / 3) * 3;
      return {
        startDate: formatYMDLocal(new Date(y, qStartMonth, 1)),
        endDate: formatYMDLocal(now),
      };
    }
    case "this_year":
      return {
        startDate: formatYMDLocal(new Date(y, 0, 1)),
        endDate: formatYMDLocal(now),
      };
    case "sl_fy": {
      const fyStartYear = m >= 3 ? y : y - 1;
      return {
        startDate: formatYMDLocal(new Date(fyStartYear, 3, 1)),
        endDate: formatYMDLocal(now),
      };
    }
    case "all":
    default:
      return { startDate: "", endDate: "" };
  }
};

const CustomLegend = ({ payload }) => {
  if (!payload) return null;
  return (
    <div className="flex justify-center gap-6 mt-4 flex-wrap">
      {payload.map((entry, index) => (
        <div key={`item-${index}`} className="flex items-center gap-2">
          <div
            className="w-3 h-3 rounded-sm"
            style={{ backgroundColor: entry.color }}
          ></div>
          <span className="text-slate-400 text-sm">{entry.value}</span>
        </div>
      ))}
    </div>
  );
};

const CustomTooltip = ({ active, payload, label, settings }) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-slate-900 border border-slate-800 p-3 rounded-lg shadow-xl">
        <p className="text-slate-400 text-xs mb-2 font-medium uppercase tracking-wider">
          {label}
        </p>
        <div className="space-y-1">
          {payload.map((entry, index) => {
            const isProfit = entry.dataKey === "profit";
            const value = entry.value;
            const color = isProfit
              ? value >= 0
                ? "#10B981"
                : "#EF4444"
              : entry.color;

            return (
              <div
                key={index}
                className="flex items-center justify-between gap-8"
              >
                <span className="text-slate-400 text-sm">{entry.name}:</span>
                <span className="font-bold text-sm" style={{ color }}>
                  {formatCurrency(value, settings)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }
  return null;
};

const INVOICE_STATUS_STYLES = {
  paid: "bg-green-900/40 text-green-400 border border-green-800",
  partially_paid: "bg-amber-900/40 text-amber-400 border border-amber-800",
  sent: "bg-blue-900/40 text-blue-400 border border-blue-800",
  overdue: "bg-red-900/40 text-red-400 border border-red-800",
  "written-off": "bg-slate-800 text-slate-400 border border-slate-700",
};

const Reports = () => {
  const { data: settings } = useSelector((state) => state.settings);
  const [activeTab, setActiveTab] = useState("sales"); // 'sales' or 'profit-loss'
  const [timeframe, setTimeframe] = useState("monthly");
  const [dateRange, setDateRange] = useState({
    startDate: "",
    endDate: "",
  });

  const queryParams = {
    timeframe,
    startDate: dateRange.startDate || undefined,
    endDate: dateRange.endDate || undefined,
  };

  const {
    data: salesResult,
    isLoading: loadingSales,
    isFetching: isFetchingSales,
  } = useQuery({
    queryKey: ["reportsSales", queryParams],
    queryFn: async () => {
      const salesRes = await apiClient.get(ENDPOINTS.REPORTS_SALES, {
        params: queryParams,
      });
      return {
        salesData: salesRes.data,
        stats: salesRes.data?.summary || {},
      };
    },
    enabled: activeTab === "sales",
    placeholderData: (previousData) => previousData,
  });

  const {
    data: profitLossResult,
    isLoading: loadingProfitLoss,
    isFetching: isFetchingProfitLoss,
  } = useQuery({
    queryKey: ["reportsProfitLoss", queryParams],
    queryFn: async () => {
      const res = await apiClient.get(ENDPOINTS.REPORTS_PROFIT_LOSS, {
        params: queryParams,
      });
      return {
        profitLossData: res.data,
        stats: res.data?.summary || {},
      };
    },
    enabled: activeTab === "profit-loss",
    placeholderData: (previousData) => previousData,
  });

  const {
    data: taxResult,
    isLoading: loadingTax,
    isFetching: isFetchingTax,
  } = useQuery({
    queryKey: ["reportsTax", dateRange.startDate, dateRange.endDate],
    queryFn: async () => {
      const res = await apiClient.get(ENDPOINTS.REPORTS_TAX, {
        params: {
          startDate: dateRange.startDate || undefined,
          endDate: dateRange.endDate || undefined,
        },
      });
      return {
        taxData: res.data,
        stats: res.data?.summary || {},
      };
    },
    enabled: activeTab === "tax",
    placeholderData: (previousData) => previousData,
  });

  const loading =
    activeTab === "sales"
      ? loadingSales
      : activeTab === "profit-loss"
        ? loadingProfitLoss
        : loadingTax;
  const isFetching =
    activeTab === "sales"
      ? isFetchingSales
      : activeTab === "profit-loss"
        ? isFetchingProfitLoss
        : isFetchingTax;
  const stats =
    activeTab === "sales"
      ? salesResult?.stats
      : activeTab === "profit-loss"
        ? profitLossResult?.stats
        : taxResult?.stats;
  const salesData = salesResult?.salesData;
  const profitLossData = profitLossResult?.profitLossData;
  const taxData = taxResult?.taxData;

  const downloadPdfMutation = useMutation({
    mutationFn: async () => {
      const endpoint =
        activeTab === "sales"
          ? ENDPOINTS.PDF_SALES_REPORT
          : ENDPOINTS.PDF_PROFIT_LOSS_REPORT;
      const response = await apiClient.post(
        endpoint,
        {
          timeframe,
          startDate: dateRange.startDate,
          endDate: dateRange.endDate,
        },
        { responseType: "blob" },
      );
      return response.data;
    },
    onSuccess: (data) => {
      const url = window.URL.createObjectURL(new Blob([data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute(
        "download",
        `${activeTab === "sales" ? "Sales" : "Profit_Loss"}_Report_${timeframe}.pdf`,
      );
      document.body.appendChild(link);
      link.click();
      link.remove();
      toast.success("PDF report downloaded");
    },
    onError: (error) => {
      console.error("Error downloading PDF:", error);
      toast.error("Failed to download report PDF");
    },
  });

  const handleDownloadPDF = () => {
    downloadPdfMutation.mutate();
  };

  const getCustomerDisplayName = (record) => {
    const customer = record?.customer;
    if (customer) {
      if (customer.firstName || customer.lastName) {
        return `${customer.firstName || ""} ${customer.lastName || ""}`.trim();
      }
      if (customer.billing?.company) return customer.billing.company;
    }
    const info = record?.customerInfo;
    if (info) {
      if (info.firstName || info.lastName) {
        return `${info.firstName || ""} ${info.lastName || ""}`.trim();
      }
      if (info.company) return info.company;
    }
    return "";
  };

  const prepareReportExport = (rawData) => {
    if (activeTab === "sales") {
      const salesList = rawData?.salesData?.salesList || [];
      const chartData = rawData?.salesData?.chartData || [];

      const csvColumns =
        salesList.length > 0
          ? [
              { key: "invoiceDate", label: "Invoice Date" },
              { key: "invoiceNumber", label: "Invoice #" },
              {
                key: "customer",
                label: "Customer",
                accessor: (inv) => getCustomerDisplayName(inv),
              },
              { key: "status", label: "Status" },
              {
                key: "netSales",
                label: "Net Sales",
                accessor: (inv) => inv.baseNetSales ?? (inv.total || 0) - (inv.tax || 0),
              },
              {
                key: "tax",
                label: "Tax",
                accessor: (inv) => inv.baseTax ?? inv.tax ?? 0,
              },
              {
                key: "total",
                label: "Total",
                accessor: (inv) => inv.baseTotal ?? inv.total ?? 0,
              },
              {
                key: "amountPaid",
                label: "Paid",
                accessor: (inv) => inv.baseAmountPaid ?? inv.amountPaid ?? 0,
              },
            ]
          : [
              { key: "name", label: "Period" },
              { key: "netSales", label: "Net Sales" },
              { key: "taxCollected", label: "Tax" },
              { key: "grossSales", label: "Gross Sales" },
              { key: "cashCollected", label: "Cash Collected" },
            ];

      return {
        rows: salesList.length > 0 ? salesList : chartData,
        columns: csvColumns,
        structuredData: {
          reportType: "sales",
          timeframe,
          dateRange,
          summary: rawData?.stats || {},
          orderCount: rawData?.salesData?.orderCount ?? 0,
          chartData,
          productBreakdown: rawData?.salesData?.productBreakdown || [],
          salesList,
        },
      };
    }

    if (activeTab === "tax") {
      const taxInvoices = rawData?.taxData?.taxInvoices || [];
      return {
        rows: taxInvoices,
        columns: [
          { key: "invoiceDate", label: "Date" },
          { key: "taxInvoiceNumber", label: "Tax Invoice #" },
          { key: "invoiceNumber", label: "Invoice #" },
          { key: "invoiceType", label: "Type" },
          { key: "customerName", label: "Customer" },
          { key: "customerTin", label: "Customer TIN" },
          { key: "placeOfSupply", label: "Place of Supply" },
          { key: "netSales", label: "Net Sales" },
          { key: "tax", label: "VAT / Tax" },
          { key: "total", label: "Total" },
        ],
        structuredData: {
          reportType: "tax-vat-summary",
          dateRange,
          summary: rawData?.stats || {},
          taxInvoices,
        },
      };
    }

    const chartData = rawData?.profitLossData?.chartData || [];
    const payments = rawData?.profitLossData?.payments || [];
    const expenses = rawData?.profitLossData?.expenses || [];

    return {
      rows: chartData,
      columns: [
        { key: "name", label: "Period" },
        { key: "netSales", label: "Net Revenue" },
        { key: "expenses", label: "Expenses" },
        { key: "badDebt", label: "Bad Debt" },
        { key: "profit", label: "Net Profit" },
        { key: "cashCollected", label: "Cash Collected" },
      ],
      structuredData: {
        reportType: "profit-loss",
        timeframe,
        dateRange,
        summary: rawData?.stats || {},
        chartData,
        payments,
        expenses,
      },
    };
  };

  if (loading && !stats)
    return <div className="text-white p-6">Loading reports...</div>;

  const isAllTime = !dateRange.startDate && !dateRange.endDate;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-white">Financial Reports</h1>
          {isAllTime && (
            <span className="text-xs text-slate-300 bg-slate-800 border border-slate-700 px-2.5 py-0.5 rounded">
              All Time
            </span>
          )}
          {isFetching && !loading && (
            <span className="text-xs text-blue-400 animate-pulse bg-blue-500/10 px-2 py-0.5 rounded">
              Updating...
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <ExportMenu
            filename={
              activeTab === "sales"
                ? `sales_report_${timeframe}`
                : activeTab === "profit-loss"
                  ? `profit_loss_report_${timeframe}`
                  : "tax_vat_summary"
            }
            data={
              activeTab === "sales"
                ? salesData
                  ? { stats, salesData }
                  : null
                : activeTab === "profit-loss"
                  ? profitLossData
                    ? { stats, profitLossData }
                    : null
                  : taxData
                    ? { stats, taxData }
                    : null
            }
            prepareExport={prepareReportExport}
            rootName={
              activeTab === "sales"
                ? "salesReport"
                : activeTab === "profit-loss"
                  ? "profitLossReport"
                  : "taxReport"
            }
            itemName="record"
            disabled={
              activeTab === "sales"
                ? !salesData
                : activeTab === "profit-loss"
                  ? !profitLossData
                  : !taxData
            }
          />
          {activeTab !== "tax" && (
            <button
              onClick={handleDownloadPDF}
              disabled={downloadPdfMutation.isPending}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg transition-colors text-sm font-medium disabled:opacity-50"
            >
              <Download size={18} />
              {downloadPdfMutation.isPending
                ? "Downloading..."
                : `Download ${activeTab === "sales" ? "Sales" : "P&L"} PDF`}
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-800">
        <button
          onClick={() => setActiveTab("sales")}
          className={`px-6 py-3 text-sm font-medium transition-colors relative ${
            activeTab === "sales"
              ? "text-blue-500"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          Sales Report
          {activeTab === "sales" && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-500"></div>
          )}
        </button>
        <button
          onClick={() => setActiveTab("profit-loss")}
          className={`px-6 py-3 text-sm font-medium transition-colors relative ${
            activeTab === "profit-loss"
              ? "text-blue-500"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          Profit & Loss
          {activeTab === "profit-loss" && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-500"></div>
          )}
        </button>
        <button
          onClick={() => setActiveTab("tax")}
          className={`px-6 py-3 text-sm font-medium transition-colors relative ${
            activeTab === "tax"
              ? "text-blue-500"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          Tax / VAT Summary
          {activeTab === "tax" && (
            <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-500"></div>
          )}
        </button>
      </div>

      {/* Filters */}
      <div className="bg-slate-900 p-4 rounded-lg border border-slate-800 flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-slate-400 text-sm font-medium mb-1">
            <Filter size={18} />
            <span>Timeframe</span>
          </div>
          <select
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value)}
            className="bg-slate-800 text-white text-sm rounded border border-slate-700 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 h-[42px]"
          >
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { label: "This Month", key: "this_month" },
            { label: "Last Month", key: "last_month" },
            { label: "This Quarter", key: "this_quarter" },
            { label: "This Year", key: "this_year" },
            { label: "SL FY (Apr–Mar)", key: "sl_fy" },
            { label: "All Time", key: "all" },
          ].map((preset) => (
            <button
              key={preset.key}
              type="button"
              onClick={() => setDateRange(getPresetRange(preset.key))}
              className="px-2.5 py-1.5 text-xs font-medium rounded border border-slate-700 bg-slate-800 text-slate-300 hover:text-white hover:border-slate-500 transition-colors"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="flex items-end gap-4 ml-auto">
          <div className="w-40">
            <DateInput
              label="From"
              value={dateRange.startDate}
              onChange={(e) =>
                setDateRange((prev) => ({ ...prev, startDate: e.target.value }))
              }
            />
          </div>
          <div className="w-40">
            <DateInput
              label="To"
              value={dateRange.endDate}
              onChange={(e) =>
                setDateRange((prev) => ({ ...prev, endDate: e.target.value }))
              }
            />
          </div>
          {(dateRange.startDate || dateRange.endDate) && (
            <button
              onClick={() => setDateRange({ startDate: "", endDate: "" })}
              className="text-slate-400 hover:text-white text-xs underline mb-3"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {activeTab === "sales" ? (
        <div className="space-y-6">
          {/* Sales Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            <div className="bg-slate-900 p-6 rounded-lg shadow border border-slate-800">
              <h3 className="text-slate-400 text-sm font-medium">
                Net Sales (Excl. Tax)
              </h3>
              <p className="text-3xl font-bold text-white mt-1">
                {formatCurrency(stats?.netSales ?? stats?.totalSales ?? 0, settings)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Accrual revenue from finalized invoices
              </p>
            </div>
            <div className="bg-slate-900 p-6 rounded-lg shadow border border-slate-800">
              <h3 className="text-slate-400 text-sm font-medium">
                Tax Collected
              </h3>
              <p className="text-3xl font-bold text-amber-400 mt-1">
                {formatCurrency(stats?.taxCollected || 0, settings)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Gross Sales (Incl. Tax):{" "}
                {formatCurrency(stats?.grossSales || 0, settings)}
              </p>
            </div>
            <div className="bg-slate-900 p-6 rounded-lg shadow border border-slate-800">
              <h3 className="text-slate-400 text-sm font-medium">
                Cash Collected
              </h3>
              <p className="text-3xl font-bold text-emerald-400 mt-1">
                {formatCurrency(stats?.cashCollected || 0, settings)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Payments received in period
              </p>
            </div>
            <div className="bg-slate-900 p-6 rounded-lg shadow border border-slate-800">
              <h3 className="text-slate-400 text-sm font-medium">
                Average Order Value
              </h3>
              <p className="text-3xl font-bold text-blue-400 mt-1">
                {formatCurrency(stats?.averageOrderValue || 0, settings)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Across {salesData?.orderCount || 0} finalized{" "}
                {(salesData?.orderCount || 0) === 1 ? "invoice" : "invoices"}
              </p>
            </div>
            <Link
              to="/outstanding-invoices"
              className="bg-slate-900 p-6 rounded-lg shadow border border-slate-800 hover:border-red-800/50 transition-colors sm:col-span-2 lg:col-span-2"
            >
              <h3 className="text-slate-400 text-sm font-medium">
                Outstanding Receivables (All Time)
              </h3>
              <p className="text-3xl font-bold text-red-400 mt-1">
                {formatCurrency(stats?.totalOutstanding || 0, settings)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Click to view unpaid &amp; overdue invoices
              </p>
            </Link>
          </div>

          {/* Sales Chart & Product Breakdown Side by Side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Sales Chart */}
            <div className="bg-slate-900 p-6 rounded-lg shadow border border-slate-800">
              <h2 className="text-lg font-medium text-white mb-4 capitalize">
                {timeframe} Net Sales vs Cash Collected
              </h2>
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={salesData?.chartData || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#475569" />
                    <XAxis dataKey="name" stroke="#94a3b8" />
                    <YAxis
                      stroke="#94a3b8"
                      width={70}
                      tickFormatter={(v) => formatCompactCurrency(v, settings)}
                    />
                    <Tooltip content={<CustomTooltip settings={settings} />} />
                    <Legend content={<CustomLegend />} />
                    <Bar
                      dataKey="netSales"
                      fill="#4F46E5"
                      name="Net Sales (Excl. Tax)"
                    />
                    <Bar
                      dataKey="cashCollected"
                      fill="#10B981"
                      name="Cash Collected"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Product Breakdown */}
            <div className="bg-slate-900 rounded-lg border border-slate-800 overflow-hidden">
              <div className="p-4 border-b border-slate-800 bg-slate-800/50 flex justify-between items-center">
                <h3 className="text-white font-medium">Top 10 Products</h3>
                <span className="text-[10px] text-slate-500 uppercase tracking-wider">
                  By Quantity (Invoiced)
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-xs">
                    <tr>
                      <th className="px-4 py-3">Product</th>
                      <th className="px-4 py-3 text-right">Qty</th>
                      <th className="px-4 py-3 text-right">Line Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {salesData?.productBreakdown?.slice(0, 10).map((p) => (
                      <tr
                        key={p._id || p.name}
                        className="hover:bg-slate-800/30"
                      >
                        <td className="px-4 py-3 text-white font-medium">
                          <div
                            className="truncate max-w-[150px]"
                            title={p.name}
                          >
                            {p.name || "Unknown Product"}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {p.sku || "-"}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right text-slate-300">
                          {p.quantity}
                        </td>
                        <td className="px-4 py-3 text-right text-blue-400 font-medium">
                          {formatCurrency(p.revenue, settings)}
                        </td>
                      </tr>
                    ))}
                    {(!salesData?.productBreakdown ||
                      salesData.productBreakdown.length === 0) && (
                      <tr>
                        <td
                          colSpan="3"
                          className="px-4 py-8 text-center text-slate-500 italic"
                        >
                          No product data found
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Sales Invoices List */}
          <div className="bg-slate-900 rounded-lg border border-slate-800 overflow-hidden">
            <div className="p-4 border-b border-slate-800 bg-slate-800/50 flex justify-between items-center">
              <h3 className="text-white font-medium">Sales Invoices</h3>
              <span className="text-xs text-slate-400">
                {salesData?.salesList?.length || 0} finalized{" "}
                {(salesData?.salesList?.length || 0) === 1
                  ? "invoice"
                  : "invoices"}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-950 text-slate-400 uppercase text-xs">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Invoice #</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Net Sales</th>
                    <th className="px-4 py-3 text-right">Tax</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {salesData?.salesList?.map((inv) => (
                    <tr key={inv._id} className="hover:bg-slate-800/30">
                      <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                        {formatDate(inv.invoiceDate, settings)}
                      </td>
                      <td className="px-4 py-3 text-white font-medium whitespace-nowrap">
                        {inv.invoiceNumber || "N/A"}
                      </td>
                      <td className="px-4 py-3 text-white">
                        {getCustomerDisplayName(inv) || "N/A"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 text-xs rounded-full capitalize ${
                            INVOICE_STATUS_STYLES[inv.status] ||
                            "bg-slate-800 text-slate-400"
                          }`}
                        >
                          {(inv.status || "").replace(/_/g, " ")}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right text-blue-400 font-medium whitespace-nowrap">
                        {formatCurrency(
                          inv.baseNetSales ??
                            (inv.total || 0) - (inv.tax || 0),
                          settings,
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-amber-400 whitespace-nowrap">
                        {formatCurrency(inv.baseTax ?? inv.tax ?? 0, settings)}
                      </td>
                      <td className="px-4 py-3 text-right text-white font-medium whitespace-nowrap">
                        {formatCurrency(
                          inv.baseTotal ?? inv.total ?? 0,
                          settings,
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-400 whitespace-nowrap">
                        {formatCurrency(
                          inv.baseAmountPaid ?? inv.amountPaid ?? 0,
                          settings,
                        )}
                      </td>
                    </tr>
                  ))}
                  {(!salesData?.salesList ||
                    salesData.salesList.length === 0) && (
                    <tr>
                      <td
                        colSpan="8"
                        className="px-4 py-8 text-center text-slate-500 italic"
                      >
                        No sales invoices found for this period
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : activeTab === "profit-loss" ? (
        <div className="space-y-6">
          {/* P&L Stats */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-slate-900 p-6 rounded-lg shadow border border-slate-800">
              <h3 className="text-slate-400 text-sm font-medium">
                Net Revenue (Excl. Tax)
              </h3>
              <p className="text-3xl font-bold text-white mt-1">
                {formatCurrency(
                  stats?.netSales ?? stats?.totalSales ?? 0,
                  settings,
                )}
              </p>
              {(stats?.cogs || 0) > 0 ? (
                <p className="text-xs text-slate-500 mt-1">
                  COGS: {formatCurrency(stats.cogs, settings)} • Gross Profit:{" "}
                  {formatCurrency(stats?.grossProfit || 0, settings)} (
                  {(stats?.grossMargin || 0).toFixed(1)}%)
                </p>
              ) : (
                <p className="text-xs text-slate-500 mt-1">
                  Output VAT: {formatCurrency(stats?.taxCollected || 0, settings)}{" "}
                  • Input VAT: {formatCurrency(stats?.inputTax || 0, settings)}
                </p>
              )}
            </div>
            <div className="bg-slate-900 p-6 rounded-lg shadow border border-slate-800">
              <h3 className="text-slate-400 text-sm font-medium">
                Operating Expenses
              </h3>
              <p className="text-3xl font-bold text-red-400 mt-1">
                {formatCurrency(stats?.totalExpenses || 0, settings)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {(stats?.inputTax || 0) > 0
                  ? `Excl. Input VAT (${formatCurrency(stats.inputTax, settings)})`
                  : "Excl. recoverable Input VAT"}
                {(stats?.badDebt || 0) > 0
                  ? ` • + Bad Debt: ${formatCurrency(stats.badDebt, settings)}`
                  : ""}
              </p>
            </div>
            <div className="bg-slate-900 p-6 rounded-lg shadow border border-slate-800">
              <h3 className="text-slate-400 text-sm font-medium">
                Net Profit (Accrual)
              </h3>
              <p
                className={`text-3xl font-bold mt-1 ${
                  (stats?.netProfit || 0) >= 0
                    ? "text-green-400"
                    : "text-red-400"
                }`}
              >
                {formatCurrency(stats?.netProfit || 0, settings)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Cash Flow: {formatCurrency(stats?.netCashFlow || 0, settings)}{" "}
                (Collected:{" "}
                {formatCurrency(stats?.cashCollected || 0, settings)})
              </p>
            </div>
          </div>

          {/* P&L Chart */}
          <div className="bg-slate-900 p-6 rounded-lg shadow border border-slate-800">
            <h2 className="text-lg font-medium text-white mb-4 capitalize">
              {timeframe} Profit &amp; Loss Breakdown
            </h2>
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={profitLossData?.chartData || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#475569" />
                  <XAxis dataKey="name" stroke="#94a3b8" />
                  <YAxis
                    stroke="#94a3b8"
                    width={70}
                    tickFormatter={(v) => formatCompactCurrency(v, settings)}
                  />
                  <Tooltip content={<CustomTooltip settings={settings} />} />
                  <Legend content={<CustomLegend />} />
                  <Bar
                    dataKey="netSales"
                    fill="#3B82F6"
                    name="Net Revenue"
                  />
                  <Bar
                    dataKey="expenses"
                    fill="#EF4444"
                    name="Expenses"
                  />
                  <Bar
                    dataKey="profit"
                    fill="#10B981"
                    name="Net Profit"
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Detailed Lists */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Payments List */}
            <div className="bg-slate-900 rounded-lg border border-slate-800 overflow-hidden">
              <div className="p-4 border-b border-slate-800 bg-slate-800/50 flex justify-between items-center">
                <h3 className="text-white font-medium">
                  Payments Received (Cash Inflow)
                </h3>
                <span className="text-xs text-emerald-400 font-medium">
                  {formatCurrency(stats?.cashCollected || 0, settings)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-xs">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Invoice #</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {profitLossData?.payments.map((p) => (
                      <tr key={p._id} className="hover:bg-slate-800/30">
                        <td className="px-4 py-3 text-slate-300">
                          {formatDate(p.date, settings)}
                        </td>
                        <td className="px-4 py-3 text-white font-medium">
                          {p.invoice?.invoiceNumber || "N/A"}
                        </td>
                        <td className="px-4 py-3 text-white">
                          {getCustomerDisplayName(p) || "N/A"}
                        </td>
                        <td className="px-4 py-3 text-right text-green-400 font-medium">
                          {formatCurrency(p.baseAmount ?? p.amount, settings)}
                        </td>
                      </tr>
                    ))}
                    {profitLossData?.payments.length === 0 && (
                      <tr>
                        <td
                          colSpan="4"
                          className="px-4 py-8 text-center text-slate-500 italic"
                        >
                          No payments found for this period
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Expenses List */}
            <div className="bg-slate-900 rounded-lg border border-slate-800 overflow-hidden">
              <div className="p-4 border-b border-slate-800 bg-slate-800/50 flex justify-between items-center">
                <h3 className="text-white font-medium">Expenses Paid</h3>
                <span className="text-xs text-red-400 font-medium">
                  {formatCurrency(stats?.totalExpenses || 0, settings)}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-xs">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {profitLossData?.expenses.map((e) => (
                      <tr key={e._id} className="hover:bg-slate-800/30">
                        <td className="px-4 py-3 text-slate-300">
                          {formatDate(e.date, settings)}
                        </td>
                        <td className="px-4 py-3 text-white">{e.category}</td>
                        <td className="px-4 py-3 text-right text-red-400 font-medium">
                          {formatCurrency(e.amount, settings)}
                        </td>
                      </tr>
                    ))}
                    {profitLossData?.expenses.length === 0 && (
                      <tr>
                        <td
                          colSpan="3"
                          className="px-4 py-8 text-center text-slate-500 italic"
                        >
                          No expenses found for this period
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Tax / VAT Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="bg-slate-900 p-6 rounded-lg shadow border border-slate-800">
              <h3 className="text-slate-400 text-sm font-medium">
                Output VAT (Sales)
              </h3>
              <p className="text-3xl font-bold text-amber-400 mt-1">
                {formatCurrency(stats?.outputTax || 0, settings)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {stats?.taxInvoiceCount || 0} invoices
                {(stats?.creditNoteCount || 0) > 0
                  ? ` • ${stats.creditNoteCount} credit notes`
                  : ""}
              </p>
            </div>
            <div className="bg-slate-900 p-6 rounded-lg shadow border border-slate-800">
              <h3 className="text-slate-400 text-sm font-medium">
                Input VAT (Expenses)
              </h3>
              <p className="text-3xl font-bold text-blue-400 mt-1">
                {formatCurrency(stats?.inputTax || 0, settings)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Recoverable tax on expenses
              </p>
            </div>
            <div className="bg-slate-900 p-6 rounded-lg shadow border border-slate-800">
              <h3 className="text-slate-400 text-sm font-medium">
                Net VAT Payable
              </h3>
              <p
                className={`text-3xl font-bold mt-1 ${
                  (stats?.netTaxPayable || 0) >= 0
                    ? "text-red-400"
                    : "text-green-400"
                }`}
              >
                {formatCurrency(stats?.netTaxPayable || 0, settings)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Output VAT − Input VAT
              </p>
            </div>
            <div className="bg-slate-900 p-6 rounded-lg shadow border border-slate-800">
              <h3 className="text-slate-400 text-sm font-medium">
                Taxable Sales (Excl. VAT)
              </h3>
              <p className="text-3xl font-bold text-white mt-1">
                {formatCurrency(stats?.taxableSales || 0, settings)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Non-taxable: {formatCurrency(stats?.nonTaxableSales || 0, settings)}
              </p>
            </div>
          </div>

          {/* IRD Tax Invoice Register */}
          <div className="bg-slate-900 rounded-lg border border-slate-800 overflow-hidden">
            <div className="p-4 border-b border-slate-800 bg-slate-800/50 flex justify-between items-center">
              <h3 className="text-white font-medium">
                IRD Tax Invoice Register
              </h3>
              <span className="text-xs text-slate-400">
                {taxData?.taxInvoices?.length || 0} entries
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-950 text-slate-400 uppercase text-xs">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Tax Invoice #</th>
                    <th className="px-4 py-3">Invoice #</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">TIN</th>
                    <th className="px-4 py-3">Place of Supply</th>
                    <th className="px-4 py-3 text-right">Net Sales</th>
                    <th className="px-4 py-3 text-right">VAT / Tax</th>
                    <th className="px-4 py-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {taxData?.taxInvoices?.map((row) => (
                    <tr key={row._id} className="hover:bg-slate-800/30">
                      <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                        {formatDate(row.invoiceDate, settings)}
                      </td>
                      <td className="px-4 py-3 text-blue-400 font-mono text-xs whitespace-nowrap">
                        {row.taxInvoiceNumber || "-"}
                      </td>
                      <td className="px-4 py-3 text-white font-medium whitespace-nowrap">
                        {row.invoiceNumber || "N/A"}
                      </td>
                      <td className="px-4 py-3 text-slate-300 capitalize whitespace-nowrap">
                        {(row.invoiceType || "tax").replace(/_/g, " ")}
                      </td>
                      <td className="px-4 py-3 text-white">
                        {row.customerName}
                      </td>
                      <td className="px-4 py-3 text-slate-400 font-mono text-xs">
                        {row.customerTin || "-"}
                      </td>
                      <td className="px-4 py-3 text-slate-400">
                        {row.placeOfSupply || "-"}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-200 whitespace-nowrap">
                        {formatCurrency(row.netSales, settings)}
                      </td>
                      <td className="px-4 py-3 text-right text-amber-400 whitespace-nowrap">
                        {formatCurrency(row.tax, settings)}
                      </td>
                      <td className="px-4 py-3 text-right text-white font-medium whitespace-nowrap">
                        {formatCurrency(row.total, settings)}
                      </td>
                    </tr>
                  ))}
                  {(!taxData?.taxInvoices ||
                    taxData.taxInvoices.length === 0) && (
                    <tr>
                      <td
                        colSpan="10"
                        className="px-4 py-8 text-center text-slate-500 italic"
                      >
                        No tax invoices found for this period
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Reports;
