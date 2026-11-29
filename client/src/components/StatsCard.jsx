const COLOR_VARIANTS = {
  green: { bg: "bg-green-500/10", text: "text-green-500" },
  blue: { bg: "bg-blue-500/10", text: "text-blue-500" },
  red: { bg: "bg-red-500/10", text: "text-red-500" },
  purple: { bg: "bg-purple-500/10", text: "text-purple-500" },
  orange: { bg: "bg-orange-500/10", text: "text-orange-500" },
  amber: { bg: "bg-amber-500/10", text: "text-amber-500" },
  emerald: { bg: "bg-emerald-500/10", text: "text-emerald-500" },
  indigo: { bg: "bg-indigo-500/10", text: "text-indigo-500" },
  slate: { bg: "bg-slate-500/10", text: "text-slate-400" },
};

const StatsCard = ({ title, value, subtitle, icon: Icon, color = "" }) => {
  const matchedKey = Object.keys(COLOR_VARIANTS).find((k) =>
    color.includes(`${k}-`),
  );
  const variant = COLOR_VARIANTS[matchedKey] || COLOR_VARIANTS.blue;

  return (
    <div className="bg-slate-900 rounded-lg shadow border border-slate-800 p-6 flex items-center">
      <div className={`p-3 rounded-full ${variant.bg} mr-4 shrink-0`}>
        <Icon className={`h-6 w-6 ${variant.text}`} />
      </div>
      <div className="min-w-0">
        <p className="text-sm text-slate-400 font-medium truncate">{title}</p>
        <p className="text-2xl font-bold text-white truncate">{value}</p>
        {subtitle && (
          <p className="text-xs text-slate-400 mt-1 truncate">{subtitle}</p>
        )}
      </div>
    </div>
  );
};

export default StatsCard;
