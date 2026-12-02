import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CalendarClock,
  Droplets,
  MapPin,
  Sun,
  Trash2,
} from 'lucide-react';
import PlantImage from './PlantImage';
import { getFriendlyStatus } from '../hooks/usePlantCare';

const statusBadgeMap = {
  Healthy: 'bg-[#EEF3EC]/95 text-[#1D452B]',
  'Needs Water': 'bg-[#FDF5F4]/95 text-[#9B4F49]',
  Attention: 'bg-[#EFE8DC]/95 text-[#5E4B3B]',
  Critical: 'bg-[#FAE8E6]/95 text-[#9B4F49]',
};

function formatShortDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function PlantCard({
  plant,
  monitoring = null,
  onWater,
  onRequestDelete,
  busy = false,
  index = 0,
  readOnly = false,
  detailPath,
}) {
  const badgeStyle = statusBadgeMap[plant.status] || statusBadgeMap.Healthy;
  const friendlyStatus = plant.friendlyStatus || getFriendlyStatus(plant.status);
  const targetDetailPath = detailPath || `/plants/${plant.id}`;

  let nextCheckText = `Check every ${plant.wateringIntervalDays} days`;
  if (monitoring?.check_status === 'check_overdue') {
    nextCheckText = 'Soil check overdue';
  } else if (monitoring?.check_status === 'check_now') {
    nextCheckText = 'Check soil today';
  } else if (monitoring?.next_check_at) {
    const formatted = formatShortDate(monitoring.next_check_at);
    if (formatted) nextCheckText = `Next soil check: ${formatted}`;
  } else if (plant.nextWatering) {
    nextCheckText = `Next check: ${plant.nextWatering}`;
  }

  return (
    <motion.article
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: Math.min(index * 0.04, 0.2) }}
      whileHover={{ y: -3 }}
      className="botanical-card group flex flex-col justify-between overflow-hidden hover:shadow-card-hover"
    >
      <div>
        <Link to={targetDetailPath} className="block p-3 pb-0">
          <PlantImage
            src={plant.photoUrl}
            alt={plant.name}
            fallbackLabel="Add a photo in plant profile"
            className="aspect-[16/10] w-full rounded-2xl"
            imgClassName="transition-transform duration-500 group-hover:scale-[1.03]"
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-3">
              <span className="rounded-full bg-[#163828]/80 px-2.5 py-1 text-[11px] font-medium capitalize text-[#FAF7F0] backdrop-blur-sm">
                {plant.environment}
              </span>
              <span
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold backdrop-blur-sm ${badgeStyle}`}
              >
                {plant.plantConditionLabel || friendlyStatus}
              </span>
            </div>
          </PlantImage>
        </Link>

        <div className="px-5 pt-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate font-display text-lg font-semibold text-[#163828]">
                {plant.name}
              </h3>
              <p className="truncate text-xs italic text-[#78857B]">
                {plant.scientificName}
              </p>
            </div>
            {plant.temperatureKnown && (
              <span className="shrink-0 rounded-full bg-[#F4EFE4] px-2.5 py-0.5 text-[11px] font-semibold text-[#5E4B3B]">
                {plant.temperature}°C
              </span>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#526056]">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-[#397049]" />
              {plant.location}
            </span>
            <span className="inline-flex items-center gap-1">
              <Sun className="h-3.5 w-3.5 text-[#C5756E]" />
              {plant.sunlightLabel || plant.lightLevel}
            </span>
          </div>

          <div className="mt-4 space-y-1.5 rounded-2xl bg-[#F4EFE4]/65 px-3.5 py-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#627B67]">Reported soil</span>
              <span className="font-semibold text-[#1C2A22]">
                {plant.soilConditionLabel}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-[#526056]">
              <span className="inline-flex items-center gap-1 font-medium text-[#275837]">
                <CalendarClock className="h-3.5 w-3.5" />
                {nextCheckText}
              </span>
              <span className="text-[#78857B]">Watered: {plant.lastWatered}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="p-5 pt-4">
        <div className="flex items-center gap-2">
          <Link
            to={targetDetailPath}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#163828] px-3.5 py-2.5 text-xs font-semibold text-[#FFFDF9] transition hover:bg-[#224F3A]"
          >
            View Plant Details
            <ArrowRight className="h-3.5 w-3.5 text-[#B5D6BC]" />
          </Link>

          {!readOnly && onWater && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onWater(plant.id)}
              title="Log Watering"
              aria-label={`Log watering for ${plant.name}`}
              className="inline-flex items-center justify-center gap-1 rounded-2xl bg-[#EEF3EC] px-3 py-2.5 text-xs font-semibold text-[#1D452B] transition hover:bg-[#DCE7DA] focus:outline-none focus:ring-2 focus:ring-[#397049]/40 disabled:opacity-60"
            >
              <Droplets className="h-3.5 w-3.5 text-[#275837]" />
              <span className="hidden sm:inline">{busy ? '...' : 'Water'}</span>
            </button>
          )}

          {!readOnly && onRequestDelete && (
            <button
              type="button"
              onClick={() => onRequestDelete(plant)}
              aria-label={`Remove ${plant.name} from garden`}
              className="inline-flex items-center justify-center rounded-2xl bg-[#FAF7F0] p-2.5 text-[#78857B] ring-1 ring-[#E7DEC9] transition hover:bg-[#FDF5F4] hover:text-[#9B4F49] focus:outline-none focus:ring-2 focus:ring-[#C5756E]/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </motion.article>
  );
}
