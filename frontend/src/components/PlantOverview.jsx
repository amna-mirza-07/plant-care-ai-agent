import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CalendarClock,
  Droplets,
  MapPin,
  Sprout,
  Sun,
  Thermometer,
} from 'lucide-react';
import PlantImage from './PlantImage';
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
      className="botanical-card overflow-hidden p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF3EC] px-3 py-1 text-[11px] font-semibold text-[#275837]">
            <Sprout className="h-3.5 w-3.5" />
            In the Spotlight
          </span>
          <h2 className="mt-2 font-display text-2xl font-semibold text-[#163828]">
            {plant.name}
          </h2>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#627B67]">
            <span className="italic">{plant.scientificName}</span>
            <span>•</span>
            <MapPin className="h-3 w-3" />
            <span>{plant.location}</span>
          </p>
        </div>

        {plants.length > 0 && onSelectPlant && (
          <select
            aria-label="Choose a plant to spotlight"
            value={plant.id}
            onChange={(e) => onSelectPlant(Number(e.target.value))}
            className="rounded-2xl border border-[#DFD6C5] bg-[#FAF7F0] px-3.5 py-2 text-xs font-semibold text-[#1C2A22] focus:border-[#397049] focus:outline-none focus:ring-2 focus:ring-[#397049]/20"
          >
            {plants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="grid gap-6 md:grid-cols-12">
        <div className="md:col-span-5">
          <Link to={`/plants/${plant.id}`} className="group block">
            <PlantImage
              src={plant.photoUrl}
              alt={plant.name}
              lazy={false}
              className="aspect-[4/3] w-full rounded-2xl ring-1 ring-[#E7DEC9]"
              imgClassName="transition-transform duration-500 group-hover:scale-[1.03]"
            >
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#081911]/75 via-[#081911]/25 to-transparent p-3.5 text-white">
                <div className="flex items-center justify-between gap-2 text-[11px] font-medium">
                  <span className="rounded-full bg-white/20 px-2.5 py-0.5 backdrop-blur-sm capitalize">
                    {plant.environment}
                  </span>
                  <span className="rounded-full bg-[#FDF5F4]/90 px-2.5 py-0.5 font-semibold text-[#163828]">
                    {friendlyStatus}
                  </span>
                </div>
              </div>
            </PlantImage>
          </Link>
        </div>

        <div className="flex flex-col justify-between gap-4 md:col-span-7">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-[#F4EFE4]/65 p-3.5">
              <p className="flex items-center gap-1.5 text-xs text-[#627B67]">
                <Droplets className="h-3.5 w-3.5 text-[#275837]" />
                Soil check
              </p>
              <p className="mt-1 text-sm font-semibold text-[#1C2A22]">
                {plant.soilConditionLabel}
              </p>
              <p className="mt-0.5 text-[11px] text-[#78857B]">
                Checked: {plant.lastSoilCheckLabel}
              </p>
            </div>

            <div className="rounded-2xl bg-[#F4EFE4]/65 p-3.5">
              <p className="flex items-center gap-1.5 text-xs text-[#627B67]">
                <Thermometer className="h-3.5 w-3.5 text-[#785F47]" />
                Temperature
              </p>
              <p className="mt-1 text-sm font-semibold text-[#1C2A22]">
                {plant.temperatureKnown ? `${plant.temperature}°C` : 'Not entered'}
              </p>
              <p className="mt-0.5 text-[11px] text-[#78857B]">
                {plant.temperatureKnown ? 'Entered by you' : 'Optional detail'}
              </p>
            </div>

            <div className="rounded-2xl bg-[#F4EFE4]/65 p-3.5">
              <p className="flex items-center gap-1.5 text-xs text-[#627B67]">
                <Sun className="h-3.5 w-3.5 text-[#9B4F49]" />
                Sunlight
              </p>
              <p className="mt-1 text-sm font-semibold text-[#1C2A22]">
                {plant.sunlightLabel || plant.lightLevel}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-[#78857B]">
                {plant.soilType || plant.potOrArea || plant.environment}
              </p>
            </div>

            <div className="rounded-2xl bg-[#F4EFE4]/65 p-3.5">
              <p className="flex items-center gap-1.5 text-xs text-[#627B67]">
                <CalendarClock className="h-3.5 w-3.5 text-[#275837]" />
                Watering rhythm
              </p>
              <p className="mt-1 text-sm font-semibold text-[#1C2A22]">
                {plant.lastWatered}
              </p>
              <p className="mt-0.5 text-[11px] text-[#78857B]">
                Check every ~{plant.wateringIntervalDays} days
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#EEF3EC]/85 px-4 py-3.5">
            <p className="max-w-sm text-xs leading-relaxed text-[#275837]">
              {plant.notes}
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => onWater(plant.id)}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-[#163828] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#224F3A] focus:outline-none focus:ring-2 focus:ring-[#397049]/40 disabled:opacity-60"
              >
                <Droplets className="h-3.5 w-3.5 text-[#B5D6BC]" />
                {busy ? 'Saving...' : 'Log Watering'}
              </button>
              <Link
                to={`/plants/${plant.id}`}
                className="inline-flex items-center gap-1 rounded-2xl bg-[#FFFDF9] px-3.5 py-2 text-xs font-semibold text-[#163828] ring-1 ring-[#D8E2D3] transition hover:bg-[#FAF7F0]"
              >
                View Profile
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </motion.section>
  );
}
