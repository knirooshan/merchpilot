const express = require("express");
const router = express.Router();
const { protect, admin } = require("../middleware/authMiddleware");
const { getTenantModels } = require("../models/tenantModels");
const { getTenantTimezone } = require("../utils/dateUtils");
const {
  getSafeTimezone,
  getPeriodRange,
  formatDateYMDInTimezone,
  shiftYMD,
  getSalesSummary,
  getSalesTimeSeries,
  getOutstandingReport,
} = require("../services/reportingService");

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

// @desc    Get dashboard statistics
// @route   GET /api/dashboard/stats?period=7d|month|year|all
// @access  Private
router.get("/stats", protect, async (req, res) => {
  try {
    const { Customer, Product } = getTenantModels(req.dbConnection);
    const { period = "month" } = req.query;

    const timezone = getSafeTimezone(await getTenantTimezone(req.dbConnection));
    const { start, end } = getPeriodRange(period, timezone);

    const [summary, outstanding, totalCustomers, totalProducts] =
      await Promise.all([
        getSalesSummary({ dbConnection: req.dbConnection, start, end }),
        getOutstandingReport({ dbConnection: req.dbConnection }),
        Customer.countDocuments(),
        Product.countDocuments({ status: { $nin: ["draft", "rejected"] } }),
      ]);

    res.json({
      periodSales: summary.netSales,
      periodGrossSales: summary.grossSales,
      periodTaxCollected: summary.taxCollected,
      periodCashCollected: summary.cashCollected,
      periodOrders: summary.orderCount,
      periodExpenses: summary.totalExpenses,
      periodBadDebt: summary.badDebt,
      periodNetProfit: summary.netProfit,
      periodNetCashFlow: summary.netCashFlow,
      totalCustomers,
      totalProducts,
      totalOutstanding: outstanding.summary.totalOutstanding,
      overdueOutstanding: outstanding.summary.overdueOutstanding,
      overdueCount: outstanding.summary.overdueCount,
    });
  } catch (error) {
    console.error("Dashboard Stats Error:", error);
    res.status(500).json({ message: error.message });
  }
});

// @desc    Get sales chart data
// @route   GET /api/dashboard/chart?period=7d|month|year|all
// @access  Private
router.get("/chart", protect, async (req, res) => {
  try {
    const { period = "month" } = req.query;
    const timezone = getSafeTimezone(await getTenantTimezone(req.dbConnection));
    const { start, end } = getPeriodRange(period, timezone);

    const timeframe =
      period === "all" ? "yearly" : period === "year" ? "monthly" : "daily";

    const series = await getSalesTimeSeries({
      dbConnection: req.dbConnection,
      timeframe,
      start,
      end,
      timezone,
    });

    const bucketMap = {};
    for (const item of series) {
      bucketMap[item.name] = item;
    }

    const chartData = [];
    const todayStr = formatDateYMDInTimezone(new Date(), timezone);

    if (period === "7d" || period === "month") {
      const days = period === "7d" ? 7 : 30;
      for (let i = days - 1; i >= 0; i--) {
        const dateStr = shiftYMD(todayStr, { days: -i });
        const [, mStr, dStr] = dateStr.split("-");
        const label = `${MONTH_NAMES[Number(mStr) - 1]} ${Number(dStr)}`;
        const bucket = bucketMap[dateStr];
        chartData.push({
          name: label,
          date: dateStr,
          sales: bucket?.netSales || 0,
          grossSales: bucket?.grossSales || 0,
          cashCollected: bucket?.cashCollected || 0,
        });
      }
    } else if (period === "year") {
      for (let i = 11; i >= 0; i--) {
        const monthStartStr = shiftYMD(todayStr, { months: -i, setDay: 1 });
        const [yStr, mStr] = monthStartStr.split("-");
        const key = `${yStr}-${mStr}`;
        const label = `${MONTH_NAMES[Number(mStr) - 1]} ${yStr}`;
        const bucket = bucketMap[key];
        chartData.push({
          name: label,
          date: key,
          sales: bucket?.netSales || 0,
          grossSales: bucket?.grossSales || 0,
          cashCollected: bucket?.cashCollected || 0,
        });
      }
    } else {
      for (const item of series) {
        chartData.push({
          name: item.name,
          date: item.name,
          sales: item.netSales || 0,
          grossSales: item.grossSales || 0,
          cashCollected: item.cashCollected || 0,
        });
      }
    }

    res.json(chartData);
  } catch (error) {
    console.error("Dashboard Chart Error:", error);
    res.status(500).json({ message: error.message });
  }
});

// @desc    Get recent activities
// @route   GET /api/dashboard/activities
// @access  Private
router.get("/activities", protect, admin, async (req, res) => {
  try {
    const { ActivityLog } = getTenantModels(req.dbConnection);

    const logs = await ActivityLog.find({})
      .populate("user", "name email")
      .sort({ createdAt: -1 })
      .limit(5);

    res.json(logs);
  } catch (error) {
    console.error("Dashboard Activities Error:", error);
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
