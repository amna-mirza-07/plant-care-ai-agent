import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Bot, Check, Sparkles, X } from 'lucide-react';

const priorityStyles = {
  Soon: 'bg-amber-50 text-amber-800 ring-amber-200',
  'Keep an eye on': 'bg-rose-50 text-rose-700 ring-rose-200',
  Good: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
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
      className="flex h-full flex-col justify-between rounded-2xl border border-emerald-100/90 bg-white p-5 shadow-card sm:p-6"
    >
      <div>
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-forest-900 text-emerald-300">
              <Bot className="h-[18px] w-[18px]" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Tips for your plant
              </h2>
              <p className="text-xs text-slate-500">
                Simple next steps based on your plants
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
            <Sparkles className="h-3 w-3" />
            {recommendations.length} {recommendations.length === 1 ? 'tip' : 'tips'}
          </span>
        </div>

        <div className="mt-4 space-y-3">
          {recommendations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-emerald-200 bg-emerald-50/40 p-6 text-center">
              <p className="text-sm font-semibold text-forest-900">
                All caught up!
              </p>
              <p className="mt-1 text-xs text-slate-500">
                All of your plants look comfortable right now.
              </p>
            </div>
          ) : (
            recommendations.map((rec) => (
              <div
                key={rec.id}
                className="rounded-xl border border-emerald-100 bg-[#f8fbf9] p-4 transition hover:border-emerald-200"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${
                        priorityStyles[rec.priority] || priorityStyles.Good
                      }`}
                    >
                      {rec.priority}
                    </span>
                    <span className="text-xs font-semibold text-slate-800">
                      {rec.plantName}
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-emerald-700">
                    {rec.badgeLabel || 'Care tip'}
                  </span>
                </div>

                <p className="mt-2 text-sm font-semibold text-slate-900">
                  {rec.title}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  {rec.reason}
                </p>

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onApply(rec.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-forest-800 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-forest-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  >
                    <Check className="h-3.5 w-3.5 text-emerald-300" />
                    {rec.actionLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDismiss(rec.id)}
                    aria-label={`Dismiss tip for ${rec.plantName}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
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
        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs font-semibold text-forest-900 transition hover:bg-emerald-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
      >
        <Bot className="h-4 w-4 text-emerald-700" />
        Chat with Plant Helper
      </Link>
    </motion.section>
  );
}
