import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Droplets,
  HeartHandshake,
  Leaf,
  Loader2,
  RefreshCw,
  Sprout,
} from 'lucide-react';
import StatCard from '../components/StatCard';
import PlantOverview from '../components/PlantOverview';
import MoistureChart from '../components/MoistureChart';
import AIRecommendation from '../components/AIRecommendation';
import PlantCard from '../components/PlantCard';
import ActivityFeed from '../components/ActivityFeed';
import SmartInsights from '../components/SmartInsights';
import { usePlantCare } from '../hooks/usePlantCare';

export default function Dashboard() {
  const {
    plants,
    recommendations,
    activities,
    stats,
    featuredPlant,
    setFeaturedPlantId,
    loading,
    error,
    busyPlantIds,
    refreshAll,
    waterPlant,
    applyRecommendation,
    dismissRecommendation,
  } = usePlantCare();

  const healthyPct = stats.total
    ? Math.round((stats.healthy / stats.total) * 100)
    : 0;

  if (loading && plants.length === 0) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
        <p className="text-sm font-medium">Opening your garden...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3.5 text-sm text-rose-800"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => refreshAll()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 transition hover:bg-rose-100 focus:outline-none focus:ring-2 focus:ring-rose-400"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Try Again
          </button>
        </div>
      )}

      {/* Welcome Header */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="flex flex-col justify-between gap-4 rounded-2xl border border-emerald-200/70 bg-gradient-to-r from-forest-900 via-forest-800 to-emerald-800 p-6 text-white shadow-card sm:flex-row sm:items-center"
      >
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-emerald-200">
            <Sprout className="h-3.5 w-3.5" />
            Your Personal Garden
          </span>
          <h1 className="mt-2.5 text-2xl font-bold tracking-tight sm:text-3xl">
            Welcome to your garden
          </h1>
          <p className="mt-1 text-sm text-emerald-100/85">
            {stats.healthy} of {stats.total} plants are doing great today.{' '}
            {stats.alerts > 0
              ? `${stats.alerts} ${stats.alerts === 1 ? 'plant needs' : 'plants need'} a little care.`
              : 'Every plant looks comfortable right now.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/plants"
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-forest-900 shadow-sm transition hover:bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-white/60"
          >
            See All My Plants
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link
            to="/assistant"
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300/35 bg-emerald-500/20 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-500/30 focus:outline-none focus:ring-2 focus:ring-emerald-300/60"
          >
            Ask Plant Helper
          </Link>
        </div>
      </motion.section>

      {/* Stat Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Plants in your garden"
          value={stats.total}
          subtitle="Saved in your collection"
          trend={stats.total > 0 ? 'Growing' : 'Empty'}
          icon={Leaf}
          tone="emerald"
          delay={0}
        />
        <StatCard
          title="Happy & healthy"
          value={`${stats.healthy} / ${stats.total}`}
          subtitle="Looking good today"
          trend={`${healthyPct}% happy`}
          icon={HeartHandshake}
          tone="teal"
          delay={0.05}
        />
        <StatCard
          title="How wet is the soil?"
          value={`${stats.avgMoisture}%`}
          subtitle="Average across your plants"
          trend={stats.avgMoisture >= 40 ? 'Just right' : 'A bit dry'}
          icon={Droplets}
          tone="sky"
          delay={0.1}
        />
        <StatCard
          title="Your plant needs attention"
          value={stats.alerts}
          subtitle={
            stats.alerts > 0 ? 'Easy care tips ready' : 'All caught up'
          }
          trend={stats.alerts > 0 ? 'Check today' : 'All good'}
          icon={AlertTriangle}
          tone="amber"
          delay={0.15}
        />
      </section>

      {plants.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-emerald-200 bg-white p-10 text-center shadow-card">
          <Leaf className="mx-auto h-9 w-9 text-emerald-500" />
          <h2 className="mt-3 text-base font-bold text-slate-900">
            No plants in your garden yet
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Add your first plant to start getting simple watering reminders and friendly care tips.
          </p>
          <Link
            to="/plants"
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-forest-800 px-4 py-2 text-xs font-semibold text-white transition hover:bg-forest-700"
          >
            Add Your First Plant
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </section>
      ) : (
        <>
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-8">
              <PlantOverview
                plant={featuredPlant}
                plants={plants}
                onSelectPlant={setFeaturedPlantId}
                onWater={waterPlant}
                busy={Boolean(featuredPlant && busyPlantIds[featuredPlant.id])}
              />
              <MoistureChart plant={featuredPlant} />
            </div>

            <div className="lg:col-span-4">
              <AIRecommendation
                recommendations={recommendations}
                onApply={applyRecommendation}
                onDismiss={dismissRecommendation}
              />
            </div>
          </section>

          <section>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  All Your Plants
                </h2>
                <p className="text-xs text-slate-500">
                  Check soil wetness and give any plant water in one click
                </p>
              </div>
              <Link
                to="/plants"
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 transition hover:text-emerald-900"
              >
                Manage plants
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {plants.map((plant, idx) => (
                <PlantCard
                  key={plant.id}
                  plant={plant}
                  onWater={waterPlant}
                  busy={Boolean(busyPlantIds[plant.id])}
                  index={idx}
                />
              ))}
            </div>
          </section>
        </>
      )}

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ActivityFeed activities={activities} />
        <SmartInsights />
      </section>
    </div>
  );
}
