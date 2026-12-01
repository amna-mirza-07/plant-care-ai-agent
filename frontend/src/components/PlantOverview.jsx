import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CalendarClock,
  Droplets,
  HeartPulse,
  Sprout,
  Sun,
  Thermometer,
  Wind,
} from 'lucide-react';
import { getFriendlyStatus } from '../hooks/usePlantCare';

export default function PlantOverview({
  plant,
  plants = [],
  onSelectPlant,
  onWater,
  busy = false,
}) {
  if (!plant) return null;
  const friendlyStatus = plant.friendlyStatus || getFriendlyStatus(plant.status);

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="rounded-2xl border border-emerald-100/90 bg-white p-5 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
            <Sprout className="h-3.5 w-3.5" />
            Plant Spotlight
          </span>
          <h2 className="mt-2 text-xl font-bold text-slate-900">
            {plant.name}
          </h2>
          <p className="text-xs text-slate-500">
            {plant.scientificName} • {plant.location}
          </p>
        </div>

        {plants.length > 0 && onSelectPlant && (
          <select
            aria-label="Choose a plant to spotlight"
            value={plant.id}
            onChange={(e) => onSelectPlant(Number(e.target.value))}
            className="rounded-xl border border-emerald-100 bg-[#f7faf8] px-3 py-2 text-xs font-semibold text-slate-700 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          >
            {plants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="mt-5 grid gap-5 md:grid-cols-12">
        <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-forest-800 via-forest-900 to-forest-950 p-5 text-white md:col-span-5">
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-emerald-200">
              {plant.potSize}
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
              <HeartPulse className="h-3.5 w-3.5" />
              {plant.healthScore}/100
            </span>
          </div>

          <div className="my-4 flex items-center justify-center">
            <svg
              viewBox="0 0 120 120"
              className="h-28 w-28 drop-shadow-md"
              aria-hidden="true"
            >
              <circle cx="60" cy="60" r="52" fill="rgba(52, 211, 153, 0.12)" />
              <path
                d="M60 95 V48"
                stroke="#6ee7b7"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              <path
                d="M60 66 C40 62 30 46 34 30 C48 32 60 44 60 66 Z"
                fill="#34d399"
                opacity="0.9"
              />
              <path
                d="M60 56 C82 52 90 36 86 22 C72 24 60 36 60 56 Z"
                fill="#10b981"
              />
              <path
                d="M44 92 H76 L72 108 H48 Z"
                fill="#d1fae5"
                opacity="0.9"
              />
            </svg>
          </div>

          <p className="text-xs leading-relaxed text-emerald-100/85">
            {plant.notes}
          </p>
        </div>

        <div className="flex flex-col justify-between gap-4 md:col-span-7">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-emerald-100 bg-[#f7faf8] p-3.5">
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <Droplets className="h-3.5 w-3.5 text-emerald-600" />
                How wet is the soil?
              </p>
              <p className="mt-1 text-xl font-bold text-slate-900">
                {plant.moisture}%
              </p>
              <p className="text-[11px] text-slate-400">
                Happy range {plant.optimalMoisture[0]}–{plant.optimalMoisture[1]}%
              </p>
            </div>

            <div className="rounded-xl border border-emerald-100 bg-[#f7faf8] p-3.5">
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <Thermometer className="h-3.5 w-3.5 text-emerald-600" />
                Room warmth
              </p>
              <p className="mt-1 text-xl font-bold text-slate-900">
                {plant.temperature}°C
              </p>
              <p className="text-[11px] text-slate-400">Comfortable spot</p>
            </div>

            <div className="rounded-xl border border-emerald-100 bg-[#f7faf8] p-3.5">
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <Wind className="h-3.5 w-3.5 text-sky-600" />
                How it&apos;s doing
              </p>
              <p className="mt-1 text-xl font-bold text-slate-900">
                {friendlyStatus}
              </p>
              <p className="text-[11px] text-slate-400">{plant.soilType}</p>
            </div>

            <div className="rounded-xl border border-emerald-100 bg-[#f7faf8] p-3.5">
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <Sun className="h-3.5 w-3.5 text-amber-500" />
                Daily sunshine
              </p>
              <p className="mt-1 text-xl font-bold text-slate-900">
                {plant.lightHours} hrs
              </p>
              <p className="text-[11px] text-slate-400">{plant.lightLevel}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-50/70 px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-forest-900">
              <CalendarClock className="h-4 w-4 text-emerald-700" />
              <span>
                Last watered <strong>{plant.lastWatered}</strong> • Next drink{' '}
                <strong>{plant.nextWatering}</strong>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => onWater(plant.id)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-60"
              >
                <Droplets className="h-3.5 w-3.5" />
                {busy ? 'Watering...' : 'Give Water'}
              </button>
              <Link
                to={`/plants/${plant.id}`}
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-semibold text-forest-900 transition hover:bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              >
                Open Checkup
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </motion.section>
  );
}
