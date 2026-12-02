import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, Lightbulb, Sparkles, Sprout } from 'lucide-react';
import { usePlantCare } from '../hooks/usePlantCare';

const badgeConfig = {
  good: {
    icon: Sprout,
    badge: 'bg-[#EEF3EC] text-[#275837]',
  },
  up: {
    icon: Sparkles,
    badge: 'bg-[#EFE8DC] text-[#5E4B3B]',
  },
  warn: {
    icon: AlertCircle,
    badge: 'bg-[#FAE8E6] text-[#9B4F49]',
  },
};

export default function SmartInsights() {
  const { plants, alerts, gardenMonitoring, stats } = usePlantCare();

  const insights = useMemo(() => {
    if (!plants.length) return [];

    const overdue = gardenMonitoring?.overdue_checks || [];
    const upcoming = gardenMonitoring?.upcoming_checks || [];
    const dryReported = plants.filter((p) => p.soilCondition === 'dry');
    const openAlerts = alerts.filter((a) => !a.is_resolved);
    const focusPlant = dryReported[0] || plants[0];

    return [
      {
        id: 'ins-focus',
        title:
          dryReported.length > 0
            ? `Check soil soon: ${focusPlant.name}`
            : `Thriving spotlight: ${focusPlant.name}`,
        metric: focusPlant.soilConditionLabel,
        description: `Kept in ${focusPlant.location} (${focusPlant.environment}). Last watered: ${focusPlant.lastWatered}.`,
        trend: dryReported.length > 0 ? 'warn' : 'good',
      },
      {
        id: 'ins-health',
        title: 'Your garden balance',
        metric: `${stats.healthy} of ${stats.total} steady`,
        description:
          overdue.length > 0
            ? `${overdue.length} ${overdue.length === 1 ? 'plant is' : 'plants are'} ready for a soil check to see whether watering is needed.`
            : `${upcoming.length} upcoming soil checks and ${stats.total} plants tracked.`,
        trend: overdue.length > 0 ? 'warn' : 'good',
      },
      {
        id: 'ins-alerts',
        title: 'Care notes & reminders',
        metric: `${openAlerts.length} reminders`,
        description:
          openAlerts.length > 0
            ? `Next up: ${openAlerts[0].message}`
            : 'No overdue reminders — keep checking soil by touch before watering.',
        trend: openAlerts.length > 0 ? 'warn' : 'up',
      },
    ];
  }, [plants, alerts, gardenMonitoring, stats]);

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.12 }}
      className="botanical-card p-5 sm:p-6"
    >
      <div className="mb-4 flex items-center gap-2.5 pb-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#FDF5F4] text-[#9B4F49]">
          <Lightbulb className="h-4 w-4" />
        </span>
        <div>
          <h2 className="font-display text-lg font-semibold text-[#163828]">
            Gentle Garden Notes
          </h2>
          <p className="text-xs text-[#627B67]">
            Helpful highlights based on your real updates
          </p>
        </div>
      </div>

      {insights.length === 0 ? (
        <div className="rounded-2xl bg-[#F4EFE4]/60 p-6 text-center">
          <p className="text-sm font-semibold text-[#1C2A22]">
            No garden notes yet
          </p>
          <p className="mt-1 text-xs text-[#6B766E]">
            Add your first plant to start seeing helpful highlights here.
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
                className="rounded-2xl bg-[#FAF7F0]/80 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#163828]">
                    {insight.title}
                  </h3>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${cfg.badge}`}
                  >
                    <TrendIcon className="h-3 w-3" />
                    {insight.metric}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#526056]">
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
