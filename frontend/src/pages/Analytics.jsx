import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  Bot,
  Droplets,
  HeartPulse,
  Loader2,
  Sprout,
} from 'lucide-react';
import StatCard from '../components/StatCard';
import { usePlantCare } from '../hooks/usePlantCare';
import { compareAgents, getApiErrorMessage } from '../services/api';

export default function Analytics() {
  const { plants, careActions, stats, loading } = usePlantCare();
  const [comparing, setComparing] = useState(false);
  const [comparison, setComparison] = useState(null);

  const locationChartData = useMemo(() => {
    const groups = new Map();
    for (const plant of plants) {
      const zone = plant.location.split('•')[0].trim() || plant.location;
      const entry = groups.get(zone) || {
        room: zone,
        moistureSum: 0,
        healthSum: 0,
        count: 0,
      };
      entry.moistureSum += plant.moisture;
      entry.healthSum += plant.healthScore;
      entry.count += 1;
      groups.set(zone, entry);
    }
    return Array.from(groups.values()).map((g) => ({
      room: g.room,
      avgMoisture: Math.round(g.moistureSum / g.count),
      avgHealth: Math.round(g.healthSum / g.count),
    }));
  }, [plants]);

  const careImpactData = useMemo(() => {
    const recent = [...careActions].slice(0, 8).reverse();
    return recent.map((act, idx) => ({
      label: act.plant_name ? `${act.plant_name.split(' ')[0]} #${idx + 1}` : `Act ${idx + 1}`,
      before: act.moisture_before ?? 0,
      after: act.moisture_after ?? act.moisture_before ?? 0,
    }));
  }, [careActions]);

  const avgHealth = useMemo(() => {
    if (!plants.length) return 0;
    return Math.round(
      plants.reduce((sum, p) => sum + p.healthScore, 0) / plants.length
    );
  }, [plants]);

  const handleRunComparison = async () => {
    setComparing(true);
    try {
      const res = await compareAgents({
        duration_hours: 24,
        initial_moisture: 60,
        seed: 1,
        prediction_horizon: 3,
      });
      setComparison(res);
      toast.success(`Comparison complete — winner: ${res.winner}`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to run agent comparison.'));
    } finally {
      setComparing(false);
    }
  };

  if (loading && plants.length === 0) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
        Loading analytics...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Analytics & Telemetry
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Live SQLite metrics across zones, care actions, and Python agent
            benchmarking.
          </p>
        </div>

        <button
          type="button"
          disabled={comparing || plants.length === 0}
          onClick={handleRunComparison}
          className="inline-flex items-center gap-2 rounded-xl bg-forest-800 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-forest-700 disabled:opacity-60"
        >
          {comparing ? (
            <Loader2 className="h-4 w-4 animate-spin text-emerald-300" />
          ) : (
            <Bot className="h-4 w-4 text-emerald-300" />
          )}
          {comparing ? 'Running 24h Replay...' : 'Compare Agents (24h)'}
        </button>
      </motion.div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="Recorded Care Actions"
          value={careActions.length}
          subtitle="Persisted in care_actions"
          trend="Live DB"
          icon={Droplets}
          tone="sky"
        />
        <StatCard
          title="Average Health Score"
          value={`${avgHealth}%`}
          subtitle="Across all monitored plants"
          trend={`${stats.healthy}/${stats.total} Healthy`}
          icon={HeartPulse}
          tone="emerald"
        />
        <StatCard
          title="Monitored Zones"
          value={locationChartData.length}
          subtitle={`${stats.total} active plants`}
          trend="Connected"
          icon={Sprout}
          tone="teal"
        />
      </div>

      {comparison && (
        <section className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-card sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                24-Hour Agent Comparison ({comparison.evaluation_id})
              </h2>
              <p className="text-xs text-slate-500">
                Identical seed ({comparison.seed}) & environmental replay •{' '}
                Winner:{' '}
                <strong className="text-emerald-700">{comparison.winner}</strong>
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {['simple_reflex', 'model_based'].map((key) => {
              const m = comparison[key];
              if (!m) return null;
              return (
                <div
                  key={key}
                  className="rounded-xl border border-emerald-100 bg-[#f8fbf9] p-4"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">
                      {key === 'simple_reflex'
                        ? 'Simple Reflex Agent'
                        : 'Model-Based Reflex Agent'}
                    </h3>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                      Score: {m.overall_score}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-600">
                    <p>Waterings: <strong>{m.watering_actions}</strong></p>
                    <p>Preventive: <strong>{m.preventive_watering_actions}</strong></p>
                    <p>Avg Moisture: <strong>{m.average_soil_moisture}%</strong></p>
                    <p>Below Target: <strong>{m.hours_below_target} hrs</strong></p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-card sm:p-6">
          <div className="mb-4 flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <BarChart3 className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Zone Moisture vs. Health Score
              </h2>
              <p className="text-xs text-slate-500">
                Computed from live plants grouped by location
              </p>
            </div>
          </div>

          {locationChartData.length === 0 ? (
            <div className="flex h-72 items-center justify-center text-xs text-slate-500">
              No plant zone data available yet.
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={locationChartData}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#e2ece6"
                  />
                  <XAxis
                    dataKey="room"
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    unit="%"
                  />
                  <Tooltip />
                  <Legend />
                  <Bar
                    dataKey="avgMoisture"
                    name="Soil Moisture %"
                    fill="#059669"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="avgHealth"
                    name="Health Score"
                    fill="#6ee7b7"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-card sm:p-6">
          <div className="mb-4 flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
              <Droplets className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Recent Care Action Moisture Impact
              </h2>
              <p className="text-xs text-slate-500">
                Moisture before vs. after logged care actions
              </p>
            </div>
          </div>

          {careImpactData.length === 0 ? (
            <div className="flex h-72 items-center justify-center text-xs text-slate-500">
              Water a plant to populate care impact telemetry.
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={careImpactData}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#e2ece6"
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#64748b', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fill: '#64748b', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    unit="%"
                  />
                  <Tooltip />
                  <Legend />
                  <Bar
                    dataKey="before"
                    name="Before %"
                    fill="#94a3b8"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="after"
                    name="After %"
                    fill="#145038"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
