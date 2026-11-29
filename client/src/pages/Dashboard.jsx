import { useState, useMemo } from "react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import apiClient from "../api/apiClient";
import { ENDPOINTS } from "../config/api";
import {
  DollarSign,
  ShoppingBag,
  Users,
  Package,
  AlertCircle,
} from "lucide-react";
import StatsCard from "../components/StatsCard";
import SalesChart from "../components/SalesChart";
import { formatCurrency } from "../utils/currency";
import { formatDate, formatTime } from "../utils/date";
import { canViewReports } from "../utils/permissions";

const PERIOD_OPTIONS = [
  { label: "7 Days", value: "7d" },
  { label: "30 Days", value: "month" },
  { label: "12 Months", value: "year" },
  { label: "All Time", value: "all" },
];

const PERIOD_LABELS = {
  "7d": "Last 7 Days",
  month: "Last 30 Days",
  year: "Last 12 Months",
  all: "All Time",
};

const Dashboard = () => {
  const { user } = useSelector((state) => state.auth);
  const { data: settings } = useSelector((state) => state.settings);
  const isVatRegistered = settings?.tax?.registered === true;
  const [period, setPeriod] = useState("month");

  const {
    data: statsRaw,
    isLoading: statsLoading,
    isFetching: statsFetching,
  } = useQuery({
    queryKey: ["dashboardStats", period],
    queryFn: async ({ signal }) => {
      const res = await apiClient.get(ENDPOINTS.DASHBOARD_STATS, {
        params: { period },
        signal,
      });
      return res.data;
    },
    placeholderData: (previousData) => previousData,
  });

  const { data: chartData = [] } = useQuery({
    queryKey: ["dashboardChart", period],
    queryFn: async ({ signal }) => {
      const res = await apiClient.get(ENDPOINTS.DASHBOARD_CHART, {
        params: { period },
        signal,
      });
      return res.data || [];
    },
    placeholderData: (previousData) => previousData,
  });

  const { data: activities = [] } = useQuery({
    queryKey: ["dashboardActivities"],
    queryFn: async ({ signal }) => {
      const res = await apiClient.get(ENDPOINTS.DASHBOARD_ACTIVITIES, {
        signal,
      });
      return res.data || [];
    },
  });

  const loading = statsLoading && !statsRaw;
  const refreshing = statsFetching && !statsLoading;

  const stats = useMemo(() => {
    if (!statsRaw) return null;
    if ("periodSales" in statsRaw) return statsRaw;
    const isMonth = period === "month";
    return {
      periodSales: isMonth
        ? (statsRaw.monthlySales ?? 0)
        : (statsRaw.totalSales ?? 0),
      periodOrders: statsRaw.totalOrders ?? 0,
      periodExpenses: isMonth
        ? (statsRaw.monthlyExpenses ?? 0)
        : (statsRaw.totalExpenses ?? 0),
      periodNetProfit: isMonth
        ? (statsRaw.monthlyNetProfit ?? 0)
        : (statsRaw.netProfit ?? 0),
      totalCustomers: statsRaw.totalCustomers ?? 0,
      totalProducts: statsRaw.totalProducts ?? 0,
      totalOutstanding: statsRaw.totalOutstanding ?? 0,
    };
  }, [statsRaw, period]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-400">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  const periodLabel = PERIOD_LABELS[period];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-white">Dashboard Overview</h1>
        <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg p-1">
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              onClick={() => setPeriod(opt.value)}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${period === opt.value
                  ? "bg-blue-600 text-white"
                  : "text-slate-400 hover:text-white"
                }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {refreshing && (
        <div className="flex items-center gap-2 text-slate-400 text-sm">
          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-500"></div>
          Updating...
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
        <StatsCard
          title={
            isVatRegistered
              ? `Net Sales (${periodLabel})`
              : `Sales (${periodLabel})`
          }
          value={formatCurrency(stats?.periodSales || 0, settings)}
          subtitle={
            isVatRegistered
              ? (stats?.periodTaxCollected || 0) > 0
                ? `Gross: ${formatCurrency(stats?.periodGrossSales || 0, settings)}`
                : "Excl. tax (accrual)"
              : "Finalized invoices"
          }
          icon={DollarSign}
          color="text-green-500 bg-green-500"
        />
        <StatsCard
          title={`Orders (${periodLabel})`}
          value={stats?.periodOrders || 0}
          subtitle="Finalized invoices"
          icon={ShoppingBag}
          color="text-blue-500 bg-blue-500"
        />
        <StatsCard
          title="Outstanding"
          value={formatCurrency(stats?.totalOutstanding || 0, settings)}
          subtitle={
            stats?.overdueCount > 0
              ? `${stats.overdueCount} overdue • All time`
              : "All-time receivables"
          }
          icon={AlertCircle}
          color="text-red-500 bg-red-500"
        />
        <StatsCard
          title="Customers"
          value={stats?.totalCustomers || 0}
          subtitle="All time"
          icon={Users}
          color="text-purple-500 bg-purple-500"
        />
        <StatsCard
          title="Active Products"
          value={stats?.totalProducts || 0}
          subtitle="All time"
          icon={Package}
          color="text-orange-500 bg-orange-500"
        />
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SalesChart data={chartData} settings={settings} period={period} />
        <div className="bg-slate-900 p-6 rounded-lg shadow border border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold text-white">
              Financial Summary
            </h3>
            <span className="text-xs text-slate-400 bg-slate-800 px-2.5 py-1 rounded">
              Accrual & Cash Flow
            </span>
          </div>
          <div className="space-y-3">
            <div className="flex justify-between items-center pb-2 border-b border-slate-800">
              <span className="text-slate-400">
                {isVatRegistered
                  ? `Net Sales (${periodLabel})`
                  : `Sales (${periodLabel})`}
                <span className="block text-xs text-slate-500">
                  {isVatRegistered
                    ? "Excl. tax, finalized invoices"
                    : "Finalized invoices"}
                </span>
              </span>
              <span className="font-semibold text-green-500">
                {formatCurrency(stats?.periodSales || 0, settings)}
              </span>
            </div>
            {isVatRegistered && (
              <div className="flex justify-between items-center pb-2 border-b border-slate-800">
                <span className="text-slate-400">
                  Tax Collected ({periodLabel})
                  <span className="block text-xs text-slate-500">
                    VAT / Sales tax liability
                  </span>
                </span>
                <span className="font-semibold text-amber-400">
                  {formatCurrency(stats?.periodTaxCollected || 0, settings)}
                </span>
              </div>
            )}
            <div className="flex justify-between items-center pb-2 border-b border-slate-800">
              <span className="text-slate-400">Expenses ({periodLabel})</span>
              <span className="font-semibold text-red-500">
                {formatCurrency(stats?.periodExpenses || 0, settings)}
              </span>
            </div>
            {(stats?.periodBadDebt || 0) > 0 && (
              <div className="flex justify-between items-center pb-2 border-b border-slate-800">
                <span className="text-slate-400">
                  Bad Debt / Write-offs ({periodLabel})
                </span>
                <span className="font-semibold text-red-400">
                  {formatCurrency(stats.periodBadDebt, settings)}
                </span>
              </div>
            )}
            <div className="flex justify-between items-center pb-3 border-b border-slate-700">
              <span className="text-white font-medium">
                Net Profit ({periodLabel})
                <span className="block text-xs text-slate-500 font-normal">
                  {isVatRegistered ? "Net Sales" : "Sales"} − Expenses
                  {(stats?.periodBadDebt || 0) > 0 ? " − Bad Debt" : ""}
                </span>
              </span>
              <span
                className={`font-bold text-lg ${(stats?.periodNetProfit || 0) >= 0
                    ? "text-green-500"
                    : "text-red-500"
                  }`}
              >
                {formatCurrency(stats?.periodNetProfit || 0, settings)}
              </span>
            </div>
            <div className="flex justify-between items-center pt-1">
              <span className="text-slate-400">
                Cash Collected ({periodLabel})
                <span className="block text-xs text-slate-500">
                  Payments received in period
                </span>
              </span>
              <span className="font-semibold text-emerald-400">
                {formatCurrency(stats?.periodCashCollected || 0, settings)}
              </span>
            </div>
            <div className="flex justify-between items-center pt-1">
              <span className="text-slate-400">
                Outstanding Receivables (All Time)
                {stats?.overdueCount > 0 && (
                  <span className="ml-2 text-xs text-orange-400">
                    ({stats.overdueCount} overdue)
                  </span>
                )}
              </span>
              {canViewReports(user) ? (
                <Link
                  to="/outstanding-invoices"
                  className="font-semibold text-red-500 hover:underline"
                >
                  {formatCurrency(stats?.totalOutstanding || 0, settings)}
                </Link>
              ) : (
                <span className="font-semibold text-red-500">
                  {formatCurrency(stats?.totalOutstanding || 0, settings)}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Recent Activities - Admin Only */}
      {user?.role === "admin" && (
        <div className="bg-slate-900 p-6 rounded-lg shadow border border-slate-800">
          <h3 className="text-lg font-bold text-white mb-4">
            Recent Activities
          </h3>
          <div className="space-y-3">
            {activities.length > 0 ? (
              activities.map((activity, index) => {
                const action = activity.action || "Unknown";
                const collection = activity.collectionName || "Unknown";
                const userName = activity.user?.name || "System";

                // Determine icon and color based on action
                let activityIcon = Package;
                let activityColor = "bg-slate-500/20 text-slate-400";

                if (action === "create") {
                  activityIcon = Package;
                  activityColor = "bg-green-500/20 text-green-400";
                } else if (action === "update") {
                  activityIcon = Package;
                  activityColor = "bg-blue-500/20 text-blue-400";
                } else if (action === "delete") {
                  activityIcon = Package;
                  activityColor = "bg-red-500/20 text-red-400";
                }

                const ActivityIcon = activityIcon;

                return (
                  <div
                    key={index}
                    className="flex items-center justify-between p-3 bg-slate-800 rounded-lg hover:bg-slate-750 transition-colors"
                  >
                    <div className="flex items-center space-x-3 flex-1">
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center ${activityColor}`}
                      >
                        <ActivityIcon size={20} />
                      </div>
                      <div className="flex-1">
                        <p className="text-white font-medium text-sm font-mono capitalize">
                          {action} {collection}
                        </p>
                        <p className="text-slate-400 text-xs mt-0.5">
                          {userName} • {activity.ip || "Unknown IP"}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-slate-400 text-xs">
                        {formatDate(activity.createdAt, settings)}
                      </p>
                      <p className="text-slate-500 text-xs">
                        {formatTime(activity.createdAt, settings)}
                      </p>
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="text-slate-400 text-center py-4">
                No recent activities
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
