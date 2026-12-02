import { motion } from 'framer-motion';

const toneStyles = {
  forest: {
    iconWrap: 'bg-[#EEF3EC] text-[#1D452B]',
    badge: 'bg-[#EEF3EC] text-[#275837]',
  },
  sage: {
    iconWrap: 'bg-[#EBF0E8] text-[#49614E]',
    badge: 'bg-[#EBF0E8] text-[#49614E]',
  },
  earth: {
    iconWrap: 'bg-[#EFE8DC] text-[#5E4B3B]',
    badge: 'bg-[#EFE8DC] text-[#5E4B3B]',
  },
  blush: {
    iconWrap: 'bg-[#FDF5F4] text-[#9B4F49]',
    badge: 'bg-[#FAE8E6] text-[#9B4F49]',
  },
};

const toneAliases = {
  emerald: 'forest',
  teal: 'sage',
  sky: 'earth',
  amber: 'blush',
};

export default function StatCard({
  title,
  value,
  subtitle,
  trend,
  icon: Icon,
  tone = 'forest',
  delay = 0,
}) {
  const mappedTone = toneAliases[tone] || tone;
  const styles = toneStyles[mappedTone] || toneStyles.forest;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay }}
      whileHover={{ y: -2 }}
      className="botanical-card p-5 hover:shadow-card-hover"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#627B67]">{title}</p>
          <p className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#163828]">
            {value}
          </p>
        </div>

        {Icon && (
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${styles.iconWrap}`}
          >
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between gap-2">
        <span className="text-xs text-[#6B766E]">{subtitle}</span>
        {trend && (
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${styles.badge}`}
          >
            {trend}
          </span>
        )}
      </div>
    </motion.div>
  );
}
