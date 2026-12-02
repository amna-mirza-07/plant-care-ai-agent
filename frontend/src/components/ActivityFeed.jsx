import { motion } from 'framer-motion';
import { Activity, AlertTriangle, Bot, Droplets, Sprout } from 'lucide-react';

const iconMap = {
  water: {
    icon: Droplets,
    style: 'bg-[#EEF3EC] text-[#275837]',
  },
  alert: {
    icon: AlertTriangle,
    style: 'bg-[#FDF5F4] text-[#9B4F49]',
  },
  ai: {
    icon: Bot,
    style: 'bg-[#EFE8DC] text-[#5E4B3B]',
  },
  sensor: {
    icon: Sprout,
    style: 'bg-[#EBF0E8] text-[#49614E]',
  },
};

export default function ActivityFeed({ activities = [] }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.1 }}
      className="botanical-card p-5 sm:p-6"
    >
      <div className="mb-4 flex items-center gap-2.5 pb-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#EEF3EC] text-[#275837]">
          <Activity className="h-4 w-4" />
        </span>
        <div>
          <h2 className="font-display text-lg font-semibold text-[#163828]">
            Recent Garden Moments
          </h2>
          <p className="text-xs text-[#627B67]">
            Waterings, soil checks, photos, and care notes
          </p>
        </div>
      </div>

      {activities.length === 0 ? (
        <div className="rounded-2xl bg-[#F4EFE4]/60 p-6 text-center">
          <p className="text-sm font-semibold text-[#1C2A22]">
            Nothing logged yet
          </p>
          <p className="mt-1 text-xs text-[#6B766E]">
            Log a watering, soil check, or note to start building your garden journal.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {activities.slice(0, 6).map((item) => {
            const config = iconMap[item.type] || iconMap.sensor;
            const Icon = config.icon;
            return (
              <div
                key={item.id}
                className="flex items-start gap-3 rounded-2xl bg-[#FAF7F0]/80 p-3"
              >
                <div
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${config.style}`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#1C2A22]">
                      {item.title}
                    </p>
                    <span className="text-[11px] text-[#78857B]">
                      {item.time}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#526056]">
                    {item.detail}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </motion.section>
  );
}
