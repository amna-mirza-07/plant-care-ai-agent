import { motion } from 'framer-motion';
import { Activity, AlertTriangle, Bot, Droplets, Radio } from 'lucide-react';

const iconMap = {
  water: {
    icon: Droplets,
    style: 'bg-emerald-50 text-emerald-600 ring-emerald-200',
  },
  alert: {
    icon: AlertTriangle,
    style: 'bg-amber-50 text-amber-600 ring-amber-200',
  },
  ai: {
    icon: Bot,
    style: 'bg-forest-50 text-forest-700 ring-forest-200',
  },
  sensor: {
    icon: Radio,
    style: 'bg-sky-50 text-sky-600 ring-sky-200',
  },
};

export default function ActivityFeed({ activities = [] }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.1 }}
      className="rounded-2xl border border-emerald-100/90 bg-white p-5 shadow-card sm:p-6"
    >
      <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3.5">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
            <Activity className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              What you&apos;ve done recently
            </h2>
            <p className="text-xs text-slate-500">
              Recent waterings, reminders, and plant check-ins
            </p>
          </div>
        </div>
      </div>

      {activities.length === 0 ? (
        <div className="rounded-xl border border-dashed border-emerald-200 bg-[#f8fbf9] p-6 text-center">
          <p className="text-sm font-semibold text-slate-800">
            Nothing logged yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Give a plant some water or run a quick checkup to see your garden timeline here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {activities.slice(0, 6).map((item) => {
            const config = iconMap[item.type] || iconMap.sensor;
            const Icon = config.icon;
            return (
              <div key={item.id} className="flex items-start gap-3">
                <div
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ring-1 ${config.style}`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-800">
                      {item.title}
                    </p>
                    <span className="text-[11px] text-slate-400">
                      {item.time}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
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
