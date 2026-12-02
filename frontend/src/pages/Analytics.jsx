import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  BarChart3,
  ClipboardCheck,
  Droplets,
  Loader2,
  Sprout,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import StatCard from '../components/StatCard';
import { SOIL_CONDITION_LABELS, usePlantCare } from '../hooks/usePlantCare';
import { fetchPlantActivities } from '../services/api';

export default function Analytics() {
  const { plants, alerts, careActions, gardenMonitoring, stats, loading } =
    usePlantCare();
  const [activityCounts, setActivityCounts] = useState(null);

  useEffect(() => {
    let cancelled = false;
    async function loadSummaryCounts() {
      if (!plants.length) {
        setActivityCounts(null);
        return;
      }
      const results = await Promise.all(
        plants.map((p) =>
          fetchPlantActivities(p.id, 100).catch(() => ({ activities: [] }))
        )
      );
      if (cancelled) return;
      const counts = {
        watering: 0,
        soil_check: 0,
        photo: 0,
        updates: 0,
      };
      for (const res of results) {
        for (const act of res.activities || []) {
          if (act.activity_type === 'watering') counts.watering += 1;
          else if (act.activity_type === 'soil_check') counts.soil_check += 1;
          else if (act.activity_type === 'photo') counts.photo += 1;
          else counts.updates += 1;
        }
      }
      setActivityCounts(counts);
    }
    loadSummaryCounts();
    return () => {
      cancelled = true;
    };
  }, [plants]);

  // Watering activity grouped by date
  const wateringTrendData = useMemo(() => {
    const byDate = new Map();
    const waterLogs = careActions.filter((a) => a.action_type === 'water');
    for (const act of waterLogs) {
      const dt = act.created_at ? new Date(act.created_at) : null;
      const key =
        dt && !Number.isNaN(dt.getTime())
          ? dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
          : 'Recent';
      byDate.set(key, (byDate.get(key) || 0) + 1);
    }
    return Array.from(byDate.entries())
      .slice(0, 10)
      .reverse()
      .map(([date, count]) => ({ date, count }));
  }, [careActions]);

  // Soil condition distribution across personal plants
  const soilTrendData = useMemo(() => {
    const counts = {
      wet: 0,
      slightly_moist: 0,
      dry: 0,
      not_checked: 0,
    };
    for (const p of plants) {
      const key = counts[p.soilCondition] !== undefined ? p.soilCondition : 'not_checked';
      counts[key] += 1;
    }
    return Object.entries(counts).map(([key, total]) => ({
      condition:
        key === 'not_checked'
          ? 'Not checked'
          : SOIL_CONDITION_LABELS[key]?.replace('Soil is ', '') || key,
      total,
    }));
  }, [plants]);

  const careActivityData = useMemo(() => {
    if (!activityCounts) return [];
    return [
      { category: 'Watering', count: activityCounts.watering },
      { category: 'Soil checks', count: activityCounts.soil_check },
      { category: 'Updates', count: activityCounts.updates },
      { category: 'Photos', count: activityCounts.photo },
    ];
  }, [activityCounts]);

  const attentionCount = useMemo(() => {
    const overdueIds = new Set(
      (gardenMonitoring?.overdue_checks || []).map((x) => x.plant_id)
    );
    for (const p of plants) {
      if (
        p.status === 'Attention' ||
        ['drooping', 'yellowing_leaves', 'brown_tips', 'pest_signs'].includes(
          p.plantCondition
        )
      ) {
        overdueIds.add(p.id);
      }
    }
    for (const a of alerts) {
      if (!a.is_resolved && a.plant_id) overdueIds.add(a.plant_id);
    }
    return overdueIds.size;
  }, [plants, alerts, gardenMonitoring]);

  const totalWaterings =
    activityCounts?.watering ??
    careActions.filter((a) => a.action_type === 'water').length;
  const totalSoilChecks = activityCounts?.soil_check ?? 0;

  if (loading && plants.length === 0) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-[#627B67]">
        <Loader2 className="h-5 w-5 animate-spin text-[#275837]" />
        Gathering your garden insights...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-7">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-wrap items-end justify-between gap-4"
      >
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF3EC] px-3 py-1 text-[11px] font-semibold text-[#275837]">
            <BarChart3 className="h-3.5 w-3.5" />
            Summaries &amp; Trends
          </span>
          <h1 className="mt-2 font-display text-2xl font-semibold text-[#163828] sm:text-3xl">
            Garden Insights
          </h1>
          <p className="mt-1 text-sm text-[#526056]">
            See how your garden is doing across watering, soil checks, and plant health.
          </p>
        </div>

        <Link
          to="/history"
          className="rounded-2xl bg-[#F4EFE4] px-4 py-2.5 text-xs font-semibold text-[#163828] transition hover:bg-[#E7DEC9]"
        >
          View Full Garden History →
        </Link>
      </motion.div>

      {/* Core Insight KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total Plants"
          value={stats.total}
          subtitle="In your personal garden"
          trend={`${stats.healthy} steady`}
          icon={Sprout}
          tone="forest"
        />
        <StatCard
          title="Watering Records"
          value={totalWaterings}
          subtitle="Logged across your plants"
          trend="Watering"
          icon={Droplets}
          tone="earth"
        />
        <StatCard
          title="Soil Checks"
          value={totalSoilChecks}
          subtitle="Manual checks saved"
          trend="Observed"
          icon={ClipboardCheck}
          tone="sage"
        />
        <StatCard
          title="Needing Attention"
          value={attentionCount}
          subtitle={
            attentionCount > 0 ? 'Check Care Reminders' : 'Garden looks calm'
          }
          trend={attentionCount > 0 ? 'Review' : 'Calm'}
          icon={AlertTriangle}
          tone="blush"
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="botanical-card p-6">
          <h2 className="font-display text-lg font-semibold text-[#163828]">
            Watering Activity Over Time
          </h2>
          <p className="mt-0.5 text-xs text-[#627B67]">
            Number of watering sessions recorded by date
          </p>

          {wateringTrendData.length === 0 ? (
            <div className="mt-4 flex h-64 items-center justify-center rounded-2xl bg-[#F4EFE4]/60 text-xs text-[#627B67]">
              Record waterings in My Garden to see trends over time.
            </div>
          ) : (
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={wateringTrendData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EAE2D3" />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: '#6B766E', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#6B766E', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip />
                  <Bar
                    dataKey="count"
                    name="Waterings"
                    fill="#163828"
                    radius={[8, 8, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="botanical-card p-6">
          <h2 className="font-display text-lg font-semibold text-[#163828]">
            Current Soil Check Breakdown
          </h2>
          <p className="mt-0.5 text-xs text-[#627B67]">
            Latest reported soil state across your personal plants
          </p>

          {plants.length === 0 ? (
            <div className="mt-4 flex h-64 items-center justify-center rounded-2xl bg-[#F4EFE4]/60 text-xs text-[#627B67]">
              Add a plant to track soil check states here.
            </div>
          ) : (
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={soilTrendData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EAE2D3" />
                  <XAxis
                    dataKey="condition"
                    tick={{ fill: '#6B766E', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#6B766E', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip />
                  <Bar
                    dataKey="total"
                    name="Plants"
                    fill="#397049"
                    radius={[8, 8, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Care Activity Mix + Attention Summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="botanical-card p-6 lg:col-span-7">
          <h2 className="font-display text-lg font-semibold text-[#163828]">
            Plant Care Activity Mix
          </h2>
          <p className="mt-0.5 text-xs text-[#627B67]">
            Distribution of logged care moments across your collection
          </p>

          {careActivityData.length === 0 ? (
            <div className="mt-4 flex h-56 items-center justify-center rounded-2xl bg-[#F4EFE4]/60 text-xs text-[#627B67]">
              Log care activities on your plants to see your activity mix.
            </div>
          ) : (
            <div className="mt-4 h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={careActivityData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EAE2D3" />
                  <XAxis
                    dataKey="category"
                    tick={{ fill: '#6B766E', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#6B766E', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip />
                  <Bar
                    dataKey="count"
                    name="Logged entries"
                    fill="#A58B70"
                    radius={[8, 8, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="botanical-card flex flex-col justify-between p-6 lg:col-span-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#163828]">
              Attention Overview
            </h2>
            <p className="mt-1 text-xs text-[#627B67]">
              Plants with overdue soil checks, alerts, or reported stress signs
            </p>

            <div className="mt-5 rounded-2xl bg-[#FDF5F4]/80 p-5">
              <p className="font-display text-3xl font-semibold text-[#9B4F49]">
                {attentionCount}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#6E4541]">
                {attentionCount === 0
                  ? 'Every plant in your garden is up to date right now.'
                  : `${attentionCount} ${
                      attentionCount === 1 ? 'plant' : 'plants'
                    } could use a soil check or condition review today.`}
              </p>
            </div>
          </div>

          <Link
            to="/reminders"
            className="mt-5 inline-flex items-center justify-center rounded-2xl bg-[#163828] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#224F3A]"
          >
            Go to Care Reminders →
          </Link>
        </section>
      </div>
    </div>
  );
}
