import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowUpRight,
  Droplets,
  MapPin,
  Sun,
  Thermometer,
  Trash2,
} from 'lucide-react';
import { getFriendlyStatus } from '../hooks/usePlantCare';

const statusBadgeMap = {
  Healthy: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  'Needs Water': 'bg-amber-50 text-amber-700 ring-amber-200',
  Attention: 'bg-rose-50 text-rose-700 ring-rose-200',
  Critical: 'bg-rose-100 text-rose-800 ring-rose-300',
};

const barColorMap = {
  Healthy: 'bg-emerald-500',
  'Needs Water': 'bg-amber-500',
  Attention: 'bg-rose-500',
  Critical: 'bg-rose-600',
};

export default function PlantCard({
  plant,
  onWater,
  onRequestDelete,
  busy = false,
  index = 0,
}) {
  const badgeStyle =
    statusBadgeMap[plant.status] || statusBadgeMap.Healthy;
  const barColor = barColorMap[plant.status] || barColorMap.Healthy;
  const friendlyStatus = plant.friendlyStatus || getFriendlyStatus(plant.status);

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: Math.min(index * 0.05, 0.25) }}
      whileHover={{ y: -3 }}
      className="flex flex-col justify-between rounded-2xl border border-emerald-100/90 bg-white p-5 shadow-card transition-shadow hover:border-emerald-200 hover:shadow-md"
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {plant.name}
            </h3>
            <p className="text-xs italic text-slate-400">
              {plant.scientificName}
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${badgeStyle}`}
          >
            {friendlyStatus}
          </span>
        </div>

        <p className="mt-2.5 flex items-center gap-1.5 text-xs text-slate-500">
          <MapPin className="h-3.5 w-3.5 text-emerald-600" />
          {plant.location}
        </p>

        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600">Soil wetness</span>
            <span className="font-semibold text-slate-900">
              {plant.moisture}%{' '}
              <span className="font-normal text-slate-400">
                (happy {plant.optimalMoisture[0]}–{plant.optimalMoisture[1]}%)
              </span>
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all duration-500 ${barColor}`}
              style={{ width: `${Math.min(100, Math.max(4, plant.moisture))}%` }}
            />
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[#f7faf8] p-2.5 text-center">
          <div>
            <p className="flex items-center justify-center gap-1 text-[11px] text-slate-400">
              <Thermometer className="h-3 w-3 text-emerald-600" /> Warmth
            </p>
            <p className="mt-0.5 text-xs font-semibold text-slate-800">
              {plant.temperature}°C
            </p>
          </div>
          <div>
            <p className="flex items-center justify-center gap-1 text-[11px] text-slate-400">
              <Sun className="h-3 w-3 text-amber-500" /> Sun
            </p>
            <p className="mt-0.5 text-xs font-semibold text-slate-800">
              {plant.lightHours}h/day
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Care score</p>
            <p className="mt-0.5 text-xs font-semibold text-emerald-700">
              {plant.healthScore}%
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => onWater(plant.id)}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-60"
        >
          <Droplets className="h-3.5 w-3.5 text-emerald-600" />
          {busy ? 'Watering...' : 'Give Water'}
        </button>
        <Link
          to={`/plants/${plant.id}`}
          className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-200 hover:bg-emerald-50/50 hover:text-forest-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
        >
          Checkup
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
        {onRequestDelete && (
          <button
            type="button"
            onClick={() => onRequestDelete(plant)}
            aria-label={`Remove ${plant.name} from garden`}
            className="inline-flex items-center justify-center rounded-xl border border-slate-200 p-2 text-slate-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </motion.div>
  );
}
