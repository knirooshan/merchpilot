import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { formatCurrency, formatCompactCurrency } from "../utils/currency";

const CustomTooltip = ({ active, payload, settings }) => {
  if (active && payload && payload.length) {
    const row = payload[0].payload;
    const isVatRegistered = settings?.tax?.registered === true;
    return (
      <div className="bg-slate-900 p-3 border border-slate-800 rounded shadow-lg space-y-1">
        <p className="text-sm font-medium text-slate-300 mb-1">{row.name}</p>
        <p className="text-sm text-blue-400 font-semibold">
          {isVatRegistered ? "Net Sales" : "Sales"}:{" "}
          {formatCurrency(row.sales || 0, settings)}
        </p>
        <p className="text-sm text-emerald-400 font-semibold">
          Cash Collected: {formatCurrency(row.cashCollected || 0, settings)}
        </p>
        {isVatRegistered && row.grossSales > (row.sales || 0) && (
          <p className="text-xs text-slate-400">
            Gross (incl. tax): {formatCurrency(row.grossSales, settings)}
          </p>
        )}
      </div>
    );
  }
  return null;
};

const SalesChart = ({ data, settings, period }) => {
  const isVatRegistered = settings?.tax?.registered === true;
  const chartTitles = {
    "7d": "Sales Volume vs Cash Collected - Last 7 Days",
    month: "Sales Volume vs Cash Collected - Last 30 Days",
    year: "Sales Volume vs Cash Collected - Last 12 Months",
    all: "Sales Volume vs Cash Collected - All Time",
  };
  const title = chartTitles[period] || "Sales Volume vs Cash Collected";

  // Avoid overprinting x-axis labels for dense periods
  const xAxisProps =
    period === "month"
      ? { interval: 4, angle: -35, textAnchor: "end", height: 50 }
      : period === "7d" || period === "year"
        ? { interval: 0, angle: -35, textAnchor: "end", height: 50 }
        : { interval: "preserveStartEnd" };

  return (
    <div className="bg-slate-900 p-6 rounded-lg shadow border border-slate-800">
      <h3 className="text-lg font-bold text-white mb-4">{title}</h3>
      <div className="h-80">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data || []}>
            <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
            <XAxis dataKey="name" stroke="#94a3b8" {...xAxisProps} />
            <YAxis
              stroke="#94a3b8"
              width={70}
              tickFormatter={(v) => formatCompactCurrency(v, settings)}
            />
            <Tooltip content={<CustomTooltip settings={settings} />} />
            <Legend />
            <Line
              type="monotone"
              dataKey="sales"
              name={isVatRegistered ? "Net Sales (Excl. Tax)" : "Sales"}
              stroke="#3b82f6"
              strokeWidth={2}
              dot={{ fill: "#3b82f6", strokeWidth: 2 }}
              activeDot={{ r: 7 }}
            />
            <Line
              type="monotone"
              dataKey="cashCollected"
              name="Cash Collected"
              stroke="#10b981"
              strokeWidth={2}
              strokeDasharray="5 5"
              dot={false}
              activeDot={{ r: 6 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default SalesChart;
