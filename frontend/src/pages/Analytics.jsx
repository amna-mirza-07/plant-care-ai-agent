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
      label: act.plant_name
        ? `${act.plant_name.split(' ')[0]} #${idx + 1}`
        : `Care ${idx + 1}`,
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
      const winnerName =
        res.winner === 'model_based'
          ? 'Early-Tip Helper'
          : res.winner === 'simple_reflex'
            ? 'Basic Helper'
            : 'Tie';
      toast.success(`24-hour garden practice finished — Best score: ${winnerName}`);
    } catch (err) {
      toast.error(
        getApiErrorMessage(err, "Couldn't run the 24-hour garden practice right now.")
      );
    } finally {
      setComparing(false);
    }
  };

  if (loading && plants.length === 0) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
        Loading your garden&apos;s progress...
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
            Your Garden&apos;s Progress
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            See how damp each room stays and how your waterings help your plants.
          </p>
        </div>

        <button
          type="button"
          disabled={comparing || plants.length === 0}
          onClick={handleRunComparison}
          className="inline-flex items-center gap-2 rounded-xl bg-forest-800 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-forest-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 disabled:opacity-60"
        >
          {comparing ? (
            <Loader2 className="h-4 w-4 animate-spin text-emerald-300" />
          ) : (
            <Bot className="h-4 w-4 text-emerald-300" />
          )}
          {comparing ? 'Running 24-hour practice...' : 'Test Care Styles (24h)'}
        </button>
      </motion.div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="Waterings & check-ins"
          value={careActions.length}
          subtitle="Care actions you've saved"
          trend="Saved"
          icon={Droplets}
          tone="sky"
        />
        <StatCard
          title="Average garden health"
          value={`${avgHealth}%`}
          subtitle="Across all your plants"
          trend={`${stats.healthy}/${stats.total} doing great`}
          icon={HeartPulse}
          tone="emerald"
        />
        <StatCard
          title="Rooms & plant spots"
          value={locationChartData.length}
          subtitle={`${stats.total} plants looked after`}
          trend="Active"
          icon={Sprout}
          tone="teal"
        />
      </div>

      {comparison && (
        <section className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-card sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                24-Hour Care Style Practice Results
              </h2>
              <p className="text-xs text-slate-500">
                Both helpers faced the exact same weather over 24 hours • Top
                result:{' '}
                <strong className="text-emerald-700">
                  {comparison.winner === 'model_based'
                    ? 'Early-Tip Helper'
                    : comparison.winner === 'simple_reflex'
                      ? 'Basic Helper'
                      : 'Tie'}
                </strong>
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
                        ? 'Basic Helper (waits until dry)'
                        : 'Early-Tip Helper (waters ahead of time)'}
                    </h3>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                      Score: {m.overall_score}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-600">
                    <p>
                      Times watered: <strong>{m.watering_actions}</strong>
                    </p>
                    <p>
                      Early waterings:{' '}
                      <strong>{m.preventive_watering_actions}</strong>
                    </p>
                    <p>
                      Avg soil wetness:{' '}
                      <strong>{m.average_soil_moisture}%</strong>
                    </p>
                    <p>
                      Hours too dry: <strong>{m.hours_below_target} hrs</strong>
                    </p>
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
                Room wetness & plant health
              </h2>
              <p className="text-xs text-slate-500">
                Average soil dampness and care score in each spot
              </p>
            </div>
          </div>

          {locationChartData.length === 0 ? (
            <div className="flex h-72 items-center justify-center text-xs text-slate-500">
              Add a plant to see how your rooms compare.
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
                    name="Soil wetness %"
                    fill="#059669"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="avgHealth"
                    name="Care score"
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
                Before & after watering
              </h2>
              <p className="text-xs text-slate-500">
                How much damper the soil got after your recent waterings
              </p>
            </div>
          </div>

          {careImpactData.length === 0 ? (
            <div className="flex h-72 items-center justify-center text-xs text-slate-500">
              Water a plant to see your progress chart here.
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
                    name="Before watering %"
                    fill="#94a3b8"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="after"
                    name="After watering %"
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
