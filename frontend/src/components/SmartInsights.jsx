import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, Lightbulb, TrendingDown, TrendingUp } from 'lucide-react';
import { usePlantCare } from '../hooks/usePlantCare';

const badgeConfig = {
  good: {
    icon: TrendingDown,
    badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  },
  up: {
    icon: TrendingUp,
    badge: 'bg-sky-50 text-sky-700 ring-sky-200',
  },
  warn: {
    icon: AlertCircle,
    badge: 'bg-amber-50 text-amber-700 ring-amber-200',
  },
};

export default function SmartInsights() {
  const { plants, alerts, careActions, stats } = usePlantCare();

  const insights = useMemo(() => {
    if (!plants.length) return [];

    const sortedByMoisture = [...plants].sort((a, b) => a.moisture - b.moisture);
    const driest = sortedByMoisture[0];
    const openAlerts = alerts.filter((a) => !a.is_resolved);
    const avgHealth = Math.round(
      plants.reduce((sum, p) => sum + p.healthScore, 0) / plants.length
    );

    const list = [
      {
        id: 'ins-driest',
        title: `Lowest Moisture Zone: ${driest.name}`,
        metric: `${driest.moisture}% moisture`,
        description: `${driest.location} — target range is ${driest.optimalMoisture[0]}–${driest.optimalMoisture[1]}% (${driest.status}).`,
        trend: driest.moisture < driest.optimalMoisture[0] ? 'warn' : 'good',
      },
      {
        id: 'ins-health',
        title: 'Collection Vitality Index',
        metric: `${avgHealth}/100 avg`,
        description: `${stats.healthy} of ${stats.total} plants are currently Healthy with ${stats.avgMoisture}% average soil moisture.`,
        trend: 'good',
      },
      {
        id: 'ins-alerts',
        title: 'Alerts & Care Telemetry',
        metric: `${openAlerts.length} open • ${careActions.length} actions`,
        description:
          openAlerts.length > 0
            ? `Active alert: ${openAlerts[0].message}`
            : 'No unresolved moisture alerts across your monitored zones.',
        trend: openAlerts.length > 0 ? 'warn' : 'up',
      },
    ];

    return list;
  }, [plants, alerts, careActions, stats]);

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.12 }}
      className="rounded-2xl border border-emerald-100/90 bg-white p-5 shadow-card sm:p-6"
    >
      <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3.5">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
            <Lightbulb className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Smart Insights
            </h2>
            <p className="text-xs text-slate-500">
              Computed from live backend telemetry
            </p>
          </div>
        </div>
      </div>

      {insights.length === 0 ? (
        <div className="rounded-xl border border-dashed border-emerald-200 bg-[#f8fbf9] p-6 text-center">
          <p className="text-sm font-semibold text-slate-800">
            No insights available yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Add plants to generate live telemetry insights.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {insights.map((insight) => {
            const cfg = badgeConfig[insight.trend] || badgeConfig.good;
            const TrendIcon = cfg.icon;
            return (
              <div
                key={insight.id}
                className="rounded-xl border border-emerald-100/80 bg-[#f8fbf9] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {insight.title}
                  </h3>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${cfg.badge}`}
                  >
                    <TrendIcon className="h-3 w-3" />
                    {insight.metric}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                  {insight.description}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </motion.section>
  );
}
