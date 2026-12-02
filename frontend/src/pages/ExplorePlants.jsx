import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Compass,
  Droplets,
  Leaf,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Sprout,
  Sun,
  Thermometer,
} from 'lucide-react';
import PlantImage from '../components/PlantImage';
import {
  CLIMATE_FILTERS,
  DIFFICULTY_FILTERS,
  ENVIRONMENT_FILTERS,
  EXPLORE_CATEGORIES,
  EXPLORE_PLANTS,
  SUNLIGHT_FILTERS,
  TEMPERATURE_FILTERS,
  findExplorePlant,
} from '../data/exploreCatalog';
import { usePlantCare } from '../hooks/usePlantCare';

const difficultyTone = {
  Easy: 'bg-[#EEF3EC] text-[#275837]',
  Moderate: 'bg-[#EFE8DC] text-[#5E4B3B]',
  'Needs Care': 'bg-[#FDF5F4] text-[#9B4F49]',
};

export default function ExplorePlants() {
  const { plantSlug } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated, demoPlants, loadDemoGarden, addPlant } = usePlantCare();

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [sunlight, setSunlight] = useState('all');
  const [environment, setEnvironment] = useState('all');
  const [climate, setClimate] = useState('all');
  const [temperature, setTemperature] = useState('all');
  const [difficulty, setDifficulty] = useState('all');
  const [addingSlug, setAddingSlug] = useState(null);

  useEffect(() => {
    if (demoPlants.length === 0) {
      loadDemoGarden({ silent: true });
    }
  }, [demoPlants.length, loadDemoGarden]);

  // Enrich the 6 preserved Example Garden items with live seeded metadata when present
  const catalog = useMemo(() => {
    return EXPLORE_PLANTS.map((entry) => {
      const demoMatch = entry.demoId
        ? demoPlants.find((p) => p.id === entry.demoId)
        : null;
      if (!demoMatch) return entry;
      return {
        ...entry,
        photoUrl: demoMatch.photoUrl || entry.photoUrl,
        scientificName: demoMatch.scientificName || entry.scientificName,
        wateringFrequencyDays:
          demoMatch.wateringIntervalDays || entry.wateringFrequencyDays,
      };
    });
  }, [demoPlants]);

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (sunlight !== 'all' && item.sunlight !== sunlight) return false;
      if (environment !== 'all' && item.environment !== environment) return false;
      if (climate !== 'all' && item.climate !== climate) return false;
      if (temperature !== 'all' && item.temperatureBand !== temperature) return false;
      if (difficulty !== 'all' && item.difficulty !== difficulty) return false;
      if (
        q &&
        !item.name.toLowerCase().includes(q) &&
        !item.scientificName.toLowerCase().includes(q) &&
        !item.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [catalog, query, category, sunlight, environment, climate, temperature, difficulty]);

  const handleAddToMyGarden = async (plantItem) => {
    if (!isAuthenticated) {
      toast('Sign in or create an account to save this plant to My Garden.');
      navigate('/register');
      return;
    }
    if (addingSlug) return;
    setAddingSlug(plantItem.slug);
    try {
      const created = await addPlant({
        name: plantItem.name,
        scientificName: plantItem.scientificName,
        plantType: plantItem.plantType,
        environment: plantItem.environment,
        location:
          plantItem.environment === 'indoor'
            ? 'Living Room • Bright Spot'
            : plantItem.environment === 'balcony'
              ? 'Sunny Balcony'
              : plantItem.environment === 'rooftop'
                ? 'Rooftop Planter'
                : 'Garden Bed',
        potOrArea: plantItem.potOrArea,
        soilType: plantItem.soilType,
        soilCondition: 'not_checked',
        sunlightExposure: plantItem.sunlight,
        temperature: '',
        plantCondition: 'healthy',
        wateringFrequency: plantItem.wateringFrequencyDays,
        careNotes: `${plantItem.wateringGuidance} ${plantItem.tips[0] || ''}`.trim(),
      });
      if (created?.id) {
        navigate(`/plants/${created.id}`);
      }
    } catch {
      // Toast already handled inside addPlant
    } finally {
      setAddingSlug(null);
    }
  };

  const resetFilters = () => {
    setQuery('');
    setCategory('All');
    setSunlight('all');
    setEnvironment('all');
    setClimate('all');
    setTemperature('all');
    setDifficulty('all');
  };

  // Individual Plant Discovery Page
  if (plantSlug) {
    const matched =
      findExplorePlant(plantSlug) ||
      catalog.find((p) => p.slug === plantSlug || String(p.demoId) === String(plantSlug));
    const detail = matched
      ? catalog.find((p) => p.slug === matched.slug) || matched
      : null;

    if (!detail) {
      return (
        <div className="botanical-card p-10 text-center">
          <h1 className="font-display text-xl font-semibold text-[#163828]">
            Plant guide not found
          </h1>
          <p className="mt-1 text-xs text-[#627B67]">
            Choose a plant from the Explore Plants library.
          </p>
          <Link
            to="/explore"
            className="mt-4 inline-flex items-center gap-1.5 rounded-2xl bg-[#163828] px-4 py-2 text-xs font-semibold text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Explore Plants
          </Link>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/explore"
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[#FFFDF9] px-4 py-2 text-xs font-semibold text-[#163828] shadow-soft ring-1 ring-[#DFD6C5] transition hover:bg-[#F3EDE1]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Explore Plants
          </Link>

          <button
            type="button"
            disabled={addingSlug === detail.slug}
            onClick={() => handleAddToMyGarden(detail)}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[#163828] px-5 py-2.5 text-xs font-semibold text-[#FFFDF9] shadow-soft transition hover:bg-[#224F3A] disabled:opacity-60"
          >
            {addingSlug === detail.slug ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5 text-[#E8C5BF]" />
            )}
            {addingSlug === detail.slug ? 'Adding...' : 'Add to My Garden'}
          </button>
        </div>

        {/* Plant Guide Header */}
        <section className="botanical-card overflow-hidden p-6">
          <div className="grid gap-7 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <PlantImage
                src={detail.photoUrl}
                alt={detail.name}
                lazy={false}
                className="aspect-[4/3] w-full rounded-2xl ring-1 ring-[#E7DEC9]"
              />
            </div>

            <div className="flex flex-col justify-between gap-5 lg:col-span-7">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#EEF3EC] px-3 py-1 text-xs font-semibold text-[#275837]">
                    {detail.category}
                  </span>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      difficultyTone[detail.difficulty] || difficultyTone.Easy
                    }`}
                  >
                    Care difficulty: {detail.difficulty}
                  </span>
                  <span className="rounded-full bg-[#F4EFE4] px-3 py-1 text-xs font-medium text-[#5E4B3B]">
                    Read-only discovery guide
                  </span>
                </div>

                <h1 className="mt-3 font-display text-3xl font-semibold text-[#163828]">
                  {detail.name}
                </h1>
                <p className="text-sm italic text-[#627B67]">
                  {detail.scientificName}
                </p>
                <p className="mt-3 text-sm leading-relaxed text-[#526056]">
                  {detail.shortSummary}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-2xl bg-[#F4EFE4]/65 p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[#163828]">
                    <Sprout className="h-4 w-4 text-[#275837]" />
                    Suitable environment
                  </p>
                  <p className="mt-1 text-xs text-[#526056]">
                    {detail.environmentLabel}
                  </p>
                </div>

                <div className="rounded-2xl bg-[#F4EFE4]/65 p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[#163828]">
                    <Thermometer className="h-4 w-4 text-[#785F47]" />
                    Temperature guidance
                  </p>
                  <p className="mt-1 text-xs text-[#526056]">
                    {detail.temperatureRange} • {detail.climateLabel}
                  </p>
                </div>

                <div className="rounded-2xl bg-[#F4EFE4]/65 p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[#163828]">
                    <Sun className="h-4 w-4 text-[#C5756E]" />
                    Sunlight requirements
                  </p>
                  <p className="mt-1 text-xs text-[#526056]">
                    {detail.sunlightLabel}
                  </p>
                </div>

                <div className="rounded-2xl bg-[#F4EFE4]/65 p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[#163828]">
                    <Calendar className="h-4 w-4 text-[#275837]" />
                    Growing season
                  </p>
                  <p className="mt-1 text-xs text-[#526056]">
                    {detail.growingSeason}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Detailed Care Guidance */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="botanical-card space-y-4 p-6 lg:col-span-6">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-[#163828]">
              <Droplets className="h-4 w-4 text-[#275837]" />
              Watering &amp; Soil Guide
            </h2>
            <div className="rounded-2xl bg-[#EEF3EC]/70 p-4">
              <p className="text-xs font-semibold text-[#163828]">
                Watering guidance (typically check every {detail.wateringFrequencyDays} days)
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#526056]">
                {detail.wateringGuidance}
              </p>
            </div>
            <div className="rounded-2xl bg-[#F4EFE4]/70 p-4">
              <p className="text-xs font-semibold text-[#163828]">
                Soil requirements ({detail.soilType})
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#526056]">
                {detail.soilRequirements}
              </p>
            </div>
          </section>

          <section className="botanical-card space-y-4 p-6 lg:col-span-6">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-[#163828]">
              <Sparkles className="h-4 w-4 text-[#C5756E]" />
              Useful Care Tips
            </h2>
            <ul className="space-y-2.5">
              {detail.tips.map((tip, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 rounded-2xl bg-[#FAF7F0] p-3.5 text-xs leading-relaxed text-[#526056]"
                >
                  <Leaf className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#275837]" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    );
  }

  // Main Discovery Library View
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
              Explore Plants • Plant Discovery Library
            </span>
            <h1 className="mt-4 font-display text-2xl font-semibold text-[#FFFDF9] sm:text-3xl">
              Discover plants you could grow
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#C9DACB]">
              Browse indoor favorites, flowers, vegetables, fruits, herbs, and succulents.
              Compare light, temperature, and soil needs, then add any plant to My Garden.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              {isAuthenticated ? (
                <Link
                  to="/plants"
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-[#FAF7F0] px-5 py-2.5 text-xs font-semibold text-[#163828] transition hover:bg-[#EFE7D8]"
                >
                  Go to My Garden
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              ) : (
                <Link
                  to="/register"
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-[#FAF7F0] px-5 py-2.5 text-xs font-semibold text-[#163828] transition hover:bg-[#EFE7D8]"
                >
                  Create Free Garden
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          </div>

          <div className="grid h-48 grid-cols-2 gap-2 p-3 lg:col-span-5 lg:h-full">
            <PlantImage
              src="/images/plants/lavender.jpg"
              alt="Blooming English Lavender"
              lazy={false}
              className="h-full rounded-2xl"
            />
            <PlantImage
              src="/images/plants/monstera.jpg"
              alt="Monstera Deliciosa"
              lazy={false}
              className="h-full rounded-2xl"
            />
          </div>
        </div>
      </motion.section>

      {/* Categories & Filters */}
      <section className="botanical-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78857B]" />
            <input
              type="text"
              aria-label="Search plant discovery library"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by common or scientific name..."
              className="botanical-input pl-11"
            />
          </div>

          <span className="text-xs font-medium text-[#627B67]">
            Showing {filteredCatalog.length} of {catalog.length} guides
          </span>
        </div>

        {/* 7 Categories + All */}
        <div
          role="group"
          aria-label="Browse by plant category"
          className="flex flex-wrap gap-1.5"
        >
          {EXPLORE_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              aria-pressed={category === cat}
              onClick={() => setCategory(cat)}
              className={`rounded-2xl px-3.5 py-2 text-xs font-semibold transition ${
                category === cat
                  ? 'bg-[#163828] text-[#FFFDF9]'
                  : 'bg-[#F4EFE4]/70 text-[#526056] hover:bg-[#EEF3EC]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Filters row */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          <select
            aria-label="Filter by sunlight"
            value={sunlight}
            onChange={(e) => setSunlight(e.target.value)}
            className="botanical-input py-2 text-xs"
          >
            {SUNLIGHT_FILTERS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by environment"
            value={environment}
            onChange={(e) => setEnvironment(e.target.value)}
            className="botanical-input py-2 text-xs"
          >
            {ENVIRONMENT_FILTERS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by climate"
            value={climate}
            onChange={(e) => setClimate(e.target.value)}
            className="botanical-input py-2 text-xs"
          >
            {CLIMATE_FILTERS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by temperature"
            value={temperature}
            onChange={(e) => setTemperature(e.target.value)}
            className="botanical-input py-2 text-xs"
          >
            {TEMPERATURE_FILTERS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by difficulty"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            className="botanical-input py-2 text-xs"
          >
            {DIFFICULTY_FILTERS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {filteredCatalog.length === 0 ? (
        <div className="botanical-card p-10 text-center">
          <Leaf className="mx-auto h-7 w-7 text-[#397049]" />
          <h2 className="mt-3 font-display text-lg font-semibold text-[#163828]">
            No plants match those filters
          </h2>
          <p className="mt-1 text-xs text-[#627B67]">
            Try widening your light, climate, or category selection.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-4 rounded-2xl bg-[#163828] px-4 py-2 text-xs font-semibold text-white"
          >
            Reset All Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
          {filteredCatalog.map((item, idx) => (
            <motion.article
              key={item.slug}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: Math.min(idx * 0.03, 0.2) }}
              whileHover={{ y: -3 }}
              className="botanical-card group flex flex-col justify-between overflow-hidden hover:shadow-card-hover"
            >
              <div>
                <Link to={`/explore/${item.slug}`} className="block p-3 pb-0">
                  <PlantImage
                    src={item.photoUrl}
                    alt={item.name}
                    className="aspect-[16/10] w-full rounded-2xl"
                    imgClassName="transition-transform duration-500 group-hover:scale-[1.03]"
                  >
                    <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-3">
                      <span className="rounded-full bg-[#163828]/80 px-2.5 py-1 text-[11px] font-medium text-[#FAF7F0] backdrop-blur-sm">
                        {item.category}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold backdrop-blur-sm ${
                          difficultyTone[item.difficulty] || difficultyTone.Easy
                        }`}
                      >
                        {item.difficulty}
                      </span>
                    </div>
                  </PlantImage>
                </Link>

                <div className="px-5 pt-4">
                  <h2 className="font-display text-lg font-semibold text-[#163828]">
                    {item.name}
                  </h2>
                  <p className="text-xs italic text-[#78857B]">
                    {item.scientificName}
                  </p>
                  <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-[#526056]">
                    {item.shortSummary}
                  </p>

                  <div className="mt-3.5 grid grid-cols-2 gap-2 rounded-2xl bg-[#F4EFE4]/65 p-3 text-[11px] text-[#526056]">
                    <span className="inline-flex items-center gap-1 truncate">
                      <Sun className="h-3.5 w-3.5 shrink-0 text-[#C5756E]" />
                      {item.sunlightLabel}
                    </span>
                    <span className="inline-flex items-center gap-1 truncate">
                      <Thermometer className="h-3.5 w-3.5 shrink-0 text-[#785F47]" />
                      {item.temperatureRange}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 p-5 pt-4">
                <Link
                  to={`/explore/${item.slug}`}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-2xl bg-[#F4EFE4] px-3.5 py-2.5 text-xs font-semibold text-[#163828] transition hover:bg-[#E7DEC9]"
                >
                  Care Guide
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <button
                  type="button"
                  disabled={addingSlug === item.slug}
                  onClick={() => handleAddToMyGarden(item)}
                  className="inline-flex items-center justify-center gap-1 rounded-2xl bg-[#163828] px-3.5 py-2.5 text-xs font-semibold text-[#FFFDF9] transition hover:bg-[#224F3A] disabled:opacity-60"
                >
                  {addingSlug === item.slug ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5 text-[#E8C5BF]" />
                  )}
                  Add to My Garden
                </button>
              </div>
            </motion.article>
          ))}
        </div>
      )}
    </div>
  );
}
