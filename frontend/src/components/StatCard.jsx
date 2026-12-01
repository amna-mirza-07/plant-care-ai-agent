import { motion } from 'framer-motion';

const toneStyles = {
  emerald: {
    iconWrap: 'bg-emerald-50 text-emerald-700 ring-emerald-200/70',
    badge: 'bg-emerald-50 text-emerald-700',
  },
  teal: {
    iconWrap: 'bg-teal-50 text-teal-700 ring-teal-200/70',
    badge: 'bg-teal-50 text-teal-700',
  },
  sky: {
    iconWrap: 'bg-sky-50 text-sky-700 ring-sky-200/70',
    badge: 'bg-sky-50 text-sky-700',
  },
  amber: {
    iconWrap: 'bg-amber-50 text-amber-700 ring-amber-200/70',
    badge: 'bg-amber-50 text-amber-700',
  },
};

export default function StatCard({
  title,
  value,
  subtitle,
  trend,
  icon: Icon,
  tone = 'emerald',
  delay = 0,
}) {
  const styles = toneStyles[tone] || toneStyles.emerald;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay }}
      whileHover={{ y: -2 }}
      className="rounded-2xl border border-emerald-100/90 bg-white p-5 shadow-card transition-shadow hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {title}
          </p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {value}
          </p>
        </div>

        {Icon && (
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 ${styles.iconWrap}`}
          >
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between gap-2">
        <span className="text-xs text-slate-500">{subtitle}</span>
        {trend && (
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${styles.badge}`}
          >
            {trend}
          </span>
        )}
      </div>
    </motion.div>
  );
}
