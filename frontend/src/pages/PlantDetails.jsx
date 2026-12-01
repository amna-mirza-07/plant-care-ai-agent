import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  Bot,
  Calendar,
  Droplets,
  Layers,
  Loader2,
  MapPin,
  ShieldCheck,
  Sparkles,
  Sun,
  Thermometer,
  Wind,
} from 'lucide-react';
import MoistureChart from '../components/MoistureChart';
import { getFriendlyStatus, usePlantCare } from '../hooks/usePlantCare';
import {
  analyzePlantWithAi,
  explainDecisionWithAi,
  fetchAgentDecisions,
  getApiErrorMessage,
} from '../services/api';

function formatFriendlyAction(action) {
  if (action === 'water') return 'Needs water';
  if (action === 'hold') return 'Plenty of water';
  if (action === 'maintain') return 'Doing great';
  return 'Take a look';
}

export default function PlantDetails() {
  const { plantId } = useParams();
  const navigate = useNavigate();
  const {
    plants,
    featuredPlant,
    loading,
    busyPlantIds,
    loadSensorsForPlant,
    waterPlant,
  } = usePlantCare();

  const [aiInsights, setAiInsights] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [decisions, setDecisions] = useState([]);

  const parsedId = plantId ? Number(plantId) : null;
  const activePlant =
    (parsedId ? plants.find((p) => p.id === parsedId) : null) ||
    (!plantId ? featuredPlant || plants[0] : null);

  useEffect(() => {
    if (!activePlant?.id) return;
    setAiInsights(null);
    loadSensorsForPlant(activePlant.id);
    fetchAgentDecisions(activePlant.id, { limit: 6 })
      .then((res) => setDecisions(res.decisions || []))
      .catch(() => setDecisions([]));
  }, [activePlant?.id, loadSensorsForPlant]);

  const handleAnalyzeWithAi = async (modeType) => {
    if (!activePlant) return;
    setAiLoading(true);
    try {
      const res =
        modeType === 'explain'
          ? await explainDecisionWithAi(activePlant.id, {})
          : await analyzePlantWithAi(activePlant.id, {});
      setAiInsights(res);
      toast.success(
        res.mode === 'groq'
          ? 'Plant checkup ready!'
          : 'Loaded care guide tips'
      );
    } catch (err) {
      toast.error(
        getApiErrorMessage(err, "Couldn't run the plant checkup right now.")
      );
    } finally {
      setAiLoading(false);
    }
  };

  if (loading && plants.length === 0) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
        Opening your plant checkup...
      </div>
    );
  }

  if (!activePlant) {
    return (
      <div className="rounded-2xl border border-dashed border-emerald-200 bg-white p-10 text-center shadow-card">
        <h1 className="text-lg font-bold text-slate-900">
          We couldn&apos;t find that plant
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          It may have been removed from your garden.
        </p>
        <Link
          to="/plants"
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-forest-800 px-4 py-2 text-xs font-semibold text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to My Plants
        </Link>
      </div>
    );
  }

  const friendlyStatus =
    activePlant.friendlyStatus || getFriendlyStatus(activePlant.status);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/plants')}
            aria-label="Back to My Plants"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-100 bg-white text-slate-700 transition hover:bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              {activePlant.name}
            </h1>
            <p className="text-xs italic text-slate-500">
              {activePlant.scientificName} • {activePlant.location}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Choose a plant to check"
            value={activePlant.id}
            onChange={(e) => navigate(`/plants/${e.target.value}`)}
            className="rounded-xl border border-emerald-100 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          >
            {plants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={Boolean(busyPlantIds[activePlant.id])}
            onClick={() => waterPlant(activePlant.id)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-60"
          >
            <Droplets className="h-4 w-4" />
            {busyPlantIds[activePlant.id] ? 'Watering...' : 'Give Water'}
          </button>
        </div>
      </div>

      {/* Telemetry Summary */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="grid grid-cols-2 gap-4 lg:grid-cols-4"
      >
        <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-card">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Droplets className="h-4 w-4 text-emerald-600" /> How wet is the soil?
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {activePlant.moisture}%
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Happy range {activePlant.optimalMoisture[0]}–
            {activePlant.optimalMoisture[1]}%
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-card">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Thermometer className="h-4 w-4 text-emerald-600" /> Room warmth
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {activePlant.temperature}°C
          </p>
          <p className="mt-1 text-xs text-slate-400">Comfortable room range</p>
        </div>

        <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-card">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Wind className="h-4 w-4 text-sky-600" /> How it&apos;s doing
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {friendlyStatus}
          </p>
          <p className="mt-1 text-xs text-slate-400">{activePlant.plantType}</p>
        </div>

        <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-card">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Sun className="h-4 w-4 text-amber-500" /> Daily sunshine
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {activePlant.lightHours} hrs
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {activePlant.lightLevel}
          </p>
        </div>
      </motion.div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <MoistureChart plant={activePlant} />
        </div>

        <div className="space-y-4 rounded-2xl border border-emerald-100 bg-white p-6 shadow-card lg:col-span-4">
          <h2 className="text-base font-bold text-slate-900">Care Guide</h2>

          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="flex items-center gap-2 text-xs text-slate-500">
                <ShieldCheck className="h-4 w-4 text-emerald-600" /> Care score
              </span>
              <span className="font-semibold text-emerald-700">
                {activePlant.healthScore} / 100
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="flex items-center gap-2 text-xs text-slate-500">
                <MapPin className="h-4 w-4 text-emerald-600" /> Room or spot
              </span>
              <span className="text-xs font-semibold text-slate-800">
                {activePlant.location}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="flex items-center gap-2 text-xs text-slate-500">
                <Layers className="h-4 w-4 text-emerald-600" /> Plant kind
              </span>
              <span className="text-right text-xs font-semibold text-slate-800">
                {activePlant.plantType}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="flex items-center gap-2 text-xs text-slate-500">
                <Calendar className="h-4 w-4 text-emerald-600" /> Watering
                reminders
              </span>
              <span className="text-xs font-semibold text-slate-800">
                Every {activePlant.wateringIntervalDays} days
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-emerald-50/70 p-4">
            <p className="text-xs font-semibold text-forest-900">Quick note</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {activePlant.notes}
            </p>
          </div>
        </div>
      </div>

      {/* Plain-English Plant Checkup & Care Tips */}
      <section className="rounded-2xl border border-emerald-100 bg-white p-6 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-forest-900 text-emerald-300">
              <Bot className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                What&apos;s wrong with my plant?
              </h2>
              <p className="text-xs text-slate-500">
                Easy-to-understand tips based on your plant&apos;s soil and watering history
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => handleAnalyzeWithAi('analyze')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-forest-800 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-forest-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-60"
            >
              {aiLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
              )}
              Check My Plant
            </button>
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => handleAnalyzeWithAi('explain')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-forest-900 transition hover:bg-emerald-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-60"
            >
              Why This Tip?
            </button>
          </div>
        </div>

        {aiInsights ? (
          <div className="mt-4 space-y-3 rounded-xl bg-[#f7faf8] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                {aiInsights.mode === 'groq'
                  ? 'Smart Plant Helper'
                  : 'Built-in Care Guide'}
              </span>
              <span className="text-[11px] text-slate-500">
                Quick check:{' '}
                <strong>
                  {formatFriendlyAction(
                    aiInsights.agent_summary?.simple_reflex?.action
                  )}
                </strong>{' '}
                • Drying trend:{' '}
                <strong>
                  {formatFriendlyAction(
                    aiInsights.agent_summary?.model_based?.action
                  )}
                </strong>
              </span>
            </div>
            <p className="text-sm leading-relaxed text-slate-800">
              {aiInsights.answer}
            </p>
            {aiInsights.recommendations?.length > 0 && (
              <ul className="list-inside list-disc space-y-1 text-xs text-slate-600">
                {aiInsights.recommendations.map((rec, i) => (
                  <li key={i}>{rec}</li>
                ))}
              </ul>
            )}
            <p className="text-[11px] text-slate-400">{aiInsights.disclaimer}</p>
          </div>
        ) : (
          <p className="mt-4 text-xs text-slate-500">
            Tap <strong>Check My Plant</strong> or <strong>Why This Tip?</strong>{' '}
            for friendly advice based on how wet the soil is right now.
            {decisions.length > 0 &&
              ` (${decisions.length} saved care check${decisions.length === 1 ? '' : 's'} on file.)`}
          </p>
        )}
      </section>
    </div>
  );
}
