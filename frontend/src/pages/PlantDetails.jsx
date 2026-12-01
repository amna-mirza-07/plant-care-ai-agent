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
import { usePlantCare } from '../hooks/usePlantCare';
import {
  analyzePlantWithAi,
  explainDecisionWithAi,
  fetchAgentDecisions,
  getApiErrorMessage,
} from '../services/api';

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
          ? 'Groq AI analysis ready'
          : 'Loaded grounded fallback analysis'
      );
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to generate AI analysis.'));
    } finally {
      setAiLoading(false);
    }
  };

  if (loading && plants.length === 0) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
        Loading plant details...
      </div>
    );
  }

  if (!activePlant) {
    return (
      <div className="rounded-2xl border border-dashed border-emerald-200 bg-white p-10 text-center shadow-card">
        <h1 className="text-lg font-bold text-slate-900">Plant not found</h1>
        <p className="mt-1 text-xs text-slate-500">
          The requested plant ID does not exist in your collection.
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/plants')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-100 bg-white text-slate-700 transition hover:bg-emerald-50"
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
            aria-label="Switch plant"
            value={activePlant.id}
            onChange={(e) => navigate(`/plants/${e.target.value}`)}
            className="rounded-xl border border-emerald-100 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm focus:border-emerald-400 focus:outline-none"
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
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500 disabled:opacity-60"
          >
            <Droplets className="h-4 w-4" />
            {busyPlantIds[activePlant.id] ? 'Watering...' : 'Water Plant'}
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
            <Droplets className="h-4 w-4 text-emerald-600" /> Soil Moisture
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {activePlant.moisture}%
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Target {activePlant.optimalMoisture[0]}–
            {activePlant.optimalMoisture[1]}%
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-card">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Thermometer className="h-4 w-4 text-emerald-600" /> Temperature
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {activePlant.temperature}°C
          </p>
          <p className="mt-1 text-xs text-slate-400">Live zone sensor</p>
        </div>

        <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-card">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Wind className="h-4 w-4 text-sky-600" /> Care Status
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {activePlant.status}
          </p>
          <p className="mt-1 text-xs text-slate-400">{activePlant.plantType}</p>
        </div>

        <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-card">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Sun className="h-4 w-4 text-amber-500" /> Daily Light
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
          <h2 className="text-base font-bold text-slate-900">
            Care Profile & Substrate
          </h2>

          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="flex items-center gap-2 text-xs text-slate-500">
                <ShieldCheck className="h-4 w-4 text-emerald-600" /> Health
                Score
              </span>
              <span className="font-semibold text-emerald-700">
                {activePlant.healthScore} / 100
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="flex items-center gap-2 text-xs text-slate-500">
                <MapPin className="h-4 w-4 text-emerald-600" /> Location
              </span>
              <span className="text-xs font-semibold text-slate-800">
                {activePlant.location}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="flex items-center gap-2 text-xs text-slate-500">
                <Layers className="h-4 w-4 text-emerald-600" /> Plant Type
              </span>
              <span className="text-right text-xs font-semibold text-slate-800">
                {activePlant.plantType}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <span className="flex items-center gap-2 text-xs text-slate-500">
                <Calendar className="h-4 w-4 text-emerald-600" /> Schedule
              </span>
              <span className="text-xs font-semibold text-slate-800">
                Every {activePlant.wateringIntervalDays} days
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-emerald-50/70 p-4">
            <p className="text-xs font-semibold text-forest-900">
              Latest Observation
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {activePlant.notes}
            </p>
          </div>
        </div>
      </div>

      {/* Live AI Explanation & Stored Agent Decisions */}
      <section className="rounded-2xl border border-emerald-100 bg-white p-6 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-forest-900 text-emerald-300">
              <Bot className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                AI Care Explanation & Agent Decisions
              </h2>
              <p className="text-xs text-slate-500">
                Grounded in stored sensor readings and Python agent evaluations
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => handleAnalyzeWithAi('analyze')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-forest-800 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-forest-700 disabled:opacity-60"
            >
              {aiLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
              )}
              Analyze Plant
            </button>
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => handleAnalyzeWithAi('explain')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-forest-900 transition hover:bg-emerald-100 disabled:opacity-60"
            >
              Explain Agent Decision
            </button>
          </div>
        </div>

        {aiInsights ? (
          <div className="mt-4 space-y-3 rounded-xl bg-[#f7faf8] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                {aiInsights.mode === 'groq'
                  ? `Groq AI (${aiInsights.model})`
                  : 'Deterministic Fallback'}
              </span>
              <span className="text-[11px] text-slate-400">
                Simple Reflex:{' '}
                <strong>
                  {aiInsights.agent_summary?.simple_reflex?.action || '—'}
                </strong>{' '}
                • Model-Based:{' '}
                <strong>
                  {aiInsights.agent_summary?.model_based?.action || '—'}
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
            Click <strong>Analyze Plant</strong> or{' '}
            <strong>Explain Agent Decision</strong> to generate a live AI
            summary from stored telemetry.
            {decisions.length > 0 &&
              ` (${decisions.length} stored agent decision record(s) found.)`}
          </p>
        )}
      </section>
    </div>
  );
}
