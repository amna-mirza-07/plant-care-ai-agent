import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Compass,
  Droplets,
  Eye,
  Leaf,
  Loader2,
  MapPin,
  RefreshCw,
  Sun,
  Thermometer,
} from 'lucide-react';
import MoistureChart from '../components/MoistureChart';
import PlantCard from '../components/PlantCard';
import PlantImage from '../components/PlantImage';
import { getFriendlyStatus, usePlantCare } from '../hooks/usePlantCare';

const discoveryCategories = [
  { key: 'all', label: 'All Plants' },
  { key: 'bright', label: 'Bright Indirect Light' },
  { key: 'low_light', label: 'Shade & Low-Care Friendly' },
  { key: 'dry_check', label: 'Ready for a Soil Check' },
];

export default function ExampleGarden() {
  const { plantId } = useParams();
  const [selectedCategory, setSelectedCategory] = useState('all');
  const {
    isAuthenticated,
    demoPlants,
    demoDashboard,
    demoMonitoringByPlant,
    demoReadingsByPlant,
    demoLoading,
    demoError,
    loadDemoGarden,
  } = usePlantCare();

  useEffect(() => {
    if (demoPlants.length === 0 && !demoLoading && !demoError) {
      loadDemoGarden();
    }
  }, [demoPlants.length, demoLoading, demoError, loadDemoGarden]);

  const filteredDemoPlants = useMemo(() => {
    if (selectedCategory === 'all') return demoPlants;
    if (selectedCategory === 'bright') {
      return demoPlants.filter((p) =>
        ['bright_indirect', 'full_sun'].includes(p.sunlightExposure)
      );
    }
    if (selectedCategory === 'low_light') {
      return demoPlants.filter((p) =>
        ['partial_sun', 'low_shade'].includes(p.sunlightExposure)
      );
    }
    if (selectedCategory === 'dry_check') {
      return demoPlants.filter((p) => p.soilCondition === 'dry' || p.status !== 'Healthy');
    }
    return demoPlants;
  }, [demoPlants, selectedCategory]);

  if (demoLoading && demoPlants.length === 0) {
    return (
      <div className="flex min-h-[55vh] flex-col items-center justify-center gap-3 text-[#627B67]">
        <Loader2 className="h-8 w-8 animate-spin text-[#275837]" />
        <p className="text-sm font-medium">Opening the Example Garden...</p>
      </div>
    );
  }

  if (demoError && demoPlants.length === 0) {
    return (
      <div className="botanical-card p-8 text-center">
        <AlertTriangle className="mx-auto h-7 w-7 text-[#9B4F49]" />
        <p className="mt-2 font-display text-lg font-semibold text-[#163828]">
          Couldn&apos;t load the Example Garden
        </p>
        <p className="mt-1 text-xs text-[#526056]">{demoError}</p>
        <button
          type="button"
          onClick={() => loadDemoGarden()}
          className="mt-4 inline-flex items-center gap-1.5 rounded-2xl bg-[#163828] px-4 py-2 text-xs font-semibold text-white"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Try Again
        </button>
      </div>
    );
  }

  // Detail view for a single Example Plant
  if (plantId) {
    const selected = demoPlants.find((p) => p.id === Number(plantId));
    if (!selected) {
      return (
        <div className="botanical-card p-10 text-center">
          <h1 className="font-display text-xl font-semibold text-[#163828]">
            Example plant not found
          </h1>
          <p className="mt-1 text-xs text-[#627B67]">
            Choose one of the sample plants from the Example Garden.
          </p>
          <Link
            to="/example"
            className="mt-4 inline-flex items-center gap-1.5 rounded-2xl bg-[#163828] px-4 py-2 text-xs font-semibold text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Example Garden
          </Link>
        </div>
      );
    }

    const readings = demoReadingsByPlant[String(selected.id)] || [];
    const monitoring = demoMonitoringByPlant[String(selected.id)] || null;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#EEF3EC] px-5 py-3.5">
          <div className="flex items-center gap-2.5 text-xs font-medium text-[#1E4731]">
            <Eye className="h-4 w-4 shrink-0 text-[#275837]" />
            <span>
              <strong>Example Garden (Read-Only):</strong> Sample plant profile.
              Create a free account to add and look after your own real plants.
            </span>
          </div>
          {!isAuthenticated ? (
            <Link
              to="/register"
              className="inline-flex items-center gap-1.5 rounded-2xl bg-[#163828] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#224F3A]"
            >
              Start My Garden
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : (
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-2xl bg-[#163828] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#224F3A]"
            >
              Back to My Garden
            </Link>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/example"
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[#FFFDF9] px-4 py-2 text-xs font-semibold text-[#163828] shadow-soft ring-1 ring-[#DFD6C5] transition hover:bg-[#F3EDE1]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Example Plants
          </Link>
          <span className="rounded-full bg-[#F4EFE4] px-3.5 py-1 text-xs font-semibold text-[#5E4B3B]">
            Sample Profile • {getFriendlyStatus(selected.status)}
          </span>
        </div>

        <section className="botanical-card p-6">
          <div className="grid gap-6 md:grid-cols-12">
            <div className="md:col-span-5">
              <PlantImage
                src={selected.photoUrl}
                alt={selected.name}
                lazy={false}
                className="aspect-[4/3] w-full rounded-2xl ring-1 ring-[#E7DEC9]"
              />
            </div>

            <div className="flex flex-col justify-between gap-4 md:col-span-7">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#EEF3EC] px-3 py-0.5 text-[11px] font-semibold text-[#275837]">
                    {selected.plantType}
                  </span>
                  {selected.potOrArea && (
                    <span className="rounded-full bg-[#F4EFE4] px-3 py-0.5 text-[11px] font-medium text-[#5E4B3B]">
                      {selected.potOrArea}
                    </span>
                  )}
                </div>
                <h1 className="mt-2 font-display text-2xl font-semibold text-[#163828]">
                  {selected.name}
                </h1>
                <p className="text-sm italic text-[#627B67]">
                  {selected.scientificName}
                </p>
                <p className="mt-2 flex items-center gap-1.5 text-xs text-[#526056]">
                  <MapPin className="h-3.5 w-3.5 text-[#397049]" />
                  {selected.location} • {selected.environment}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl bg-[#F4EFE4]/65 p-3.5">
                  <p className="flex items-center gap-1 text-[11px] text-[#627B67]">
                    <Droplets className="h-3.5 w-3.5 text-[#275837]" />
                    Reported soil
                  </p>
                  <p className="mt-1 text-xs font-semibold text-[#1C2A22]">
                    {selected.soilConditionLabel}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#F4EFE4]/65 p-3.5">
                  <p className="flex items-center gap-1 text-[11px] text-[#627B67]">
                    <Thermometer className="h-3.5 w-3.5 text-[#785F47]" />
                    Temperature
                  </p>
                  <p className="mt-1 text-xs font-semibold text-[#1C2A22]">
                    {selected.temperatureKnown ? `${selected.temperature}°C` : 'Not entered'}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#F4EFE4]/65 p-3.5">
                  <p className="flex items-center gap-1 text-[11px] text-[#627B67]">
                    <Sun className="h-3.5 w-3.5 text-[#C5756E]" />
                    Sunlight
                  </p>
                  <p className="mt-1 text-xs font-semibold text-[#1C2A22]">
                    {selected.sunlightLabel}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#F4EFE4]/65 p-3.5">
                  <p className="flex items-center gap-1 text-[11px] text-[#627B67]">
                    <CalendarClock className="h-3.5 w-3.5 text-[#275837]" />
                    Last watered
                  </p>
                  <p className="mt-1 text-xs font-semibold text-[#1C2A22]">
                    {monitoring?.elapsed_watering_label || selected.lastWatered}
                  </p>
                </div>
              </div>

              <p className="rounded-2xl bg-[#EEF3EC] px-4 py-3 text-xs leading-relaxed text-[#1E4731]">
                {monitoring?.reminder_message || selected.notes}
              </p>
            </div>
          </div>
        </section>

        <MoistureChart plant={selected} readings={readings} />
      </div>
    );
  }

  return (
    <div className="space-y-7">
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="overflow-hidden rounded-3xl bg-[#163828] text-[#FAF7F0] shadow-card"
      >
        <div className="grid items-center gap-6 lg:grid-cols-12">
          <div className="p-6 sm:p-8 lg:col-span-7 lg:p-10">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#24533C] px-3 py-1 text-[11px] font-semibold text-[#CFE4D3]">
              <Compass className="h-3.5 w-3.5 text-[#E8C5BF]" />
              Public Botanical Showcase • Read-Only
            </span>
            <h1 className="mt-4 font-display text-2xl font-semibold text-[#FFFDF9] sm:text-3xl">
              Example Garden &amp; Plant Discovery
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#C9DACB]">
              Browse {demoPlants.length} curated houseplants to explore soil types,
              light preferences, and care rhythms before building your own personal garden.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              {!isAuthenticated ? (
                <>
                  <Link
                    to="/register"
                    className="inline-flex items-center gap-1.5 rounded-2xl bg-[#FAF7F0] px-5 py-2.5 text-xs font-semibold text-[#163828] transition hover:bg-[#EFE7D8]"
                  >
                    Create My Own Garden
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    to="/login"
                    className="inline-flex items-center gap-1.5 rounded-2xl bg-[#24533C] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#2F684C]"
                  >
                    Sign In
                  </Link>
                </>
              ) : (
                <Link
                  to="/"
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-[#FAF7F0] px-5 py-2.5 text-xs font-semibold text-[#163828] transition hover:bg-[#EFE7D8]"
                >
                  Return to My Personal Garden
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          </div>

          <div className="grid h-48 grid-cols-2 gap-2 p-3 lg:col-span-5 lg:h-full">
            <PlantImage
              src="/images/plants/fiddle-leaf-fig.jpg"
              alt="Fiddle Leaf Fig sample"
              lazy={false}
              className="h-full rounded-2xl"
            />
            <PlantImage
              src="/images/plants/calathea.jpg"
              alt="Calathea Orbifolia sample"
              lazy={false}
              className="h-full rounded-2xl"
            />
          </div>
        </div>
      </motion.section>

      {demoDashboard && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="botanical-card p-5">
            <p className="text-xs font-medium text-[#627B67]">Showcase collection</p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-[#163828]">
              {demoDashboard.total_plants} plants
            </p>
          </div>
          <div className="botanical-card p-5">
            <p className="text-xs font-medium text-[#627B67]">Feeling steady</p>
            <p className="mt-1.5 font-display text-2xl font-semibold text-[#275837]">
              {demoDashboard.healthy_plants} thriving
            </p>
          </div>
          <div className="botanical-card p-5">
            <p className="text-xs font-medium text-[#627B67]">Personal vs. Example</p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#526056]">
              Read-only sample garden. Your own plants stay completely private in your account.
            </p>
          </div>
        </div>
      )}

      {/* Discovery Categories */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-[#FFFDF9] p-3.5 shadow-soft ring-1 ring-[#EAE2D3]/80">
        <div className="flex flex-wrap items-center gap-1.5">
          {discoveryCategories.map((cat) => (
            <button
              key={cat.key}
              type="button"
              onClick={() => setSelectedCategory(cat.key)}
              className={`rounded-2xl px-3.5 py-2 text-xs font-semibold transition ${
                selectedCategory === cat.key
                  ? 'bg-[#163828] text-[#FFFDF9]'
                  : 'bg-[#F4EFE4]/60 text-[#526056] hover:bg-[#EEF3EC]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <span className="inline-flex items-center gap-1.5 px-2 text-xs text-[#627B67]">
          <Leaf className="h-3.5 w-3.5 text-[#397049]" />
          Showing {filteredDemoPlants.length} of {demoPlants.length}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
        {filteredDemoPlants.map((plant, idx) => (
          <PlantCard
            key={plant.id}
            plant={plant}
            monitoring={demoMonitoringByPlant[String(plant.id)] || null}
            index={idx}
            readOnly
            detailPath={`/example/plants/${plant.id}`}
          />
        ))}
      </div>
    </div>
  );
}
