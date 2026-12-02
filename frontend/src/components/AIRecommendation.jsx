import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Bot, Check, Sparkles, X } from 'lucide-react';

const priorityStyles = {
  Soon: 'bg-[#FAE8E6] text-[#9B4F49]',
  'Keep an eye on': 'bg-[#EFE8DC] text-[#5E4B3B]',
  Good: 'bg-[#EEF3EC] text-[#275837]',
};

export default function AIRecommendation({
  recommendations = [],
  onApply,
  onDismiss,
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.08 }}
      className="botanical-card flex h-full flex-col justify-between p-5 sm:p-6"
    >
      <div>
        <div className="flex items-center justify-between gap-2 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#163828] text-[#E8C5BF]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-[#163828]">
                Care Suggestions
              </h2>
              <p className="text-xs text-[#627B67]">
                Tailored to your plants&apos; updates
              </p>
            </div>
          </div>

          <span className="rounded-full bg-[#FDF5F4] px-2.5 py-1 text-[11px] font-semibold text-[#9B4F49]">
            {recommendations.length} {recommendations.length === 1 ? 'tip' : 'tips'}
          </span>
        </div>

        <div className="space-y-3">
          {recommendations.length === 0 ? (
            <div className="rounded-2xl bg-[#EEF3EC]/65 p-6 text-center">
              <p className="font-display text-base font-semibold text-[#163828]">
                Everything feels calm
              </p>
              <p className="mt-1 text-xs text-[#526056]">
                All of your plants look well cared for right now.
              </p>
            </div>
          ) : (
            recommendations.map((rec) => (
              <div
                key={rec.id}
                className="rounded-2xl bg-[#F6F2E9] p-4 transition hover:bg-[#F0EAD9]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                        priorityStyles[rec.priority] || priorityStyles.Good
                      }`}
                    >
                      {rec.priority}
                    </span>
                    <span className="text-xs font-semibold text-[#1C2A22]">
                      {rec.plantName}
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-[#49614E]">
                    {rec.badgeLabel || 'Care tip'}
                  </span>
                </div>

                <p className="mt-2 text-sm font-semibold text-[#163828]">
                  {rec.title}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#526056]">
                  {rec.reason}
                </p>

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onApply(rec.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#163828] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#224F3A]"
                  >
                    <Check className="h-3.5 w-3.5 text-[#B5D6BC]" />
                    {rec.actionLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDismiss(rec.id)}
                    aria-label={`Dismiss tip for ${rec.plantName}`}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#FFFDF9] px-2.5 py-1.5 text-xs font-medium text-[#526056] transition hover:bg-[#FAF7F0]"
                  >
                    <X className="h-3.5 w-3.5" />
                    Hide
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <Link
        to="/assistant"
        className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#EEF3EC] px-4 py-2.5 text-xs font-semibold text-[#163828] transition hover:bg-[#E1EAE0]"
      >
        <Bot className="h-4 w-4 text-[#275837]" />
        Ask Plant Helper
      </Link>
    </motion.section>
  );
}
