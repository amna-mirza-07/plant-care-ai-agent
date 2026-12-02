import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Compass,
  History,
  Leaf,
  Loader2,
  Plus,
  RefreshCw,
  Sprout,
} from 'lucide-react';
import PlantImage from '../components/PlantImage';
import StatCard from '../components/StatCard';
import { usePlantCare } from '../hooks/usePlantCare';

function formatRelativeActivityTime(iso) {
  if (!iso) return 'Recently';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'Recently';
  const mins = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'} ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr${hrs === 1 ? '' : 's'} ago`;
  const days = Math.floor(hrs / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

export default function Dashboard() {
  const {
    user,
    plants,
    activities,
    gardenMonitoring,
    stats,
    featuredPlant,
    loading,
    error,
    refreshAll,
  } = usePlantCare();

  const overdueChecks = gardenMonitoring?.overdue_checks || [];
  const upcomingChecks = gardenMonitoring?.upcoming_checks || [];

  const recentPreview = useMemo(() => {
    const manualActs = (gardenMonitoring?.recent_activities || []).map((act) => ({
      id: `pa-${act.id}`,
      plantId: act.plant_id,
      plantName: act.plant_name || `Plant #${act.plant_id}`,
      typeLabel: act.activity_type.replace('_', ' '),
      detail: act.summary,
      time: formatRelativeActivityTime(act.occurred_at),
    }));
    if (manualActs.length > 0) {
      return manualActs.slice(0, 3);
    }
    return activities.slice(0, 3).map((act) => ({
      id: act.id,
      plantId: null,
      plantName: act.title,
      typeLabel: act.type,
      detail: act.detail,
      time: act.time,
    }));
  }, [gardenMonitoring?.recent_activities, activities]);

  const heroPhoto =
    featuredPlant?.photoUrl ||
    plants.find((p) => p.photoUrl)?.photoUrl ||
    '/images/plants/monstera.jpg';

  if (loading && plants.length === 0) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-[#627B67]">
        <Loader2 className="h-8 w-8 animate-spin text-[#275837]" />
        <p className="text-sm font-medium">Opening Garden Home...</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-7">
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FDF5F4] px-5 py-3.5 text-sm text-[#9B4F49] ring-1 ring-[#F2CFCB]"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => refreshAll()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFDF9] px-3 py-1.5 text-xs font-semibold text-[#9B4F49] ring-1 ring-[#F2CFCB]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Try Again
          </button>
        </div>
      )}

      {/* Botanical Hero Banner */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="overflow-hidden rounded-3xl bg-[#163828] text-[#FAF7F0] shadow-card"
      >
        <div className="grid items-center gap-6 lg:grid-cols-12">
          <div className="p-6 sm:p-8 lg:col-span-7 lg:p-10">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#24533C] px-3 py-1 text-[11px] font-semibold text-[#CFE4D3]">
              <Sprout className="h-3.5 w-3.5 text-[#E8C5BF]" />
              Garden Home
            </span>
            <h1 className="mt-4 font-display text-2xl font-semibold tracking-tight text-[#FFFDF9] sm:text-3xl">
              {user?.name ? `Good day, ${user.name}` : 'Welcome to your garden'}
            </h1>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-[#C9DACB]">
              {stats.total === 0
                ? 'Your personal sanctuary is ready. Add plants you grow in My Garden or discover new ideas in Explore Plants.'
                : `You are caring for ${stats.total} ${
                    stats.total === 1 ? 'plant' : 'plants'
                  }. ${
                    overdueChecks.length > 0
                      ? `${overdueChecks.length} ${
                          overdueChecks.length === 1 ? 'plant is' : 'plants are'
                        } ready for a soil check.`
                      : 'All soil check schedules are on track.'
                  }`}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                to="/plants"
                className="inline-flex items-center gap-2 rounded-2xl bg-[#FAF7F0] px-5 py-2.5 text-xs font-semibold text-[#163828] shadow-soft transition hover:bg-[#EFE7D8]"
              >
                Open My Garden
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                to="/explore"
                className="inline-flex items-center gap-2 rounded-2xl bg-[#24533C] px-5 py-2.5 text-xs font-semibold text-[#FFFDF9] transition hover:bg-[#2F684C]"
              >
                <Compass className="h-3.5 w-3.5 text-[#E8C5BF]" />
                Explore Plants
              </Link>
            </div>
          </div>

          <div className="relative h-52 lg:col-span-5 lg:h-full lg:min-h-[250px]">
            <PlantImage
              src={heroPhoto}
              alt={featuredPlant?.name || 'Botanical houseplant showcase'}
              lazy={false}
              className="h-full w-full"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#163828]/80 via-transparent to-transparent lg:bg-gradient-to-r lg:from-[#163828] lg:via-[#163828]/25 lg:to-transparent" />
          </div>
        </div>
      </motion.section>

      {/* Concise Overview Summary */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="Personal Plants"
          value={stats.total}
          subtitle={stats.total === 0 ? 'Add your first plant' : `${stats.healthy} looking healthy`}
          trend="My Garden"
          icon={Leaf}
          tone="forest"
          delay={0}
        />

        <StatCard
          title="Upcoming Care"
          value={upcomingChecks.length}
          subtitle="Soil checks coming up soon"
          trend={upcomingChecks.length > 0 ? 'View schedule' : 'All caught up'}
          icon={CalendarClock}
          tone="sage"
          delay={0.04}
        />

        <StatCard
          title="Checks Due Today"
          value={overdueChecks.length}
          subtitle={
            overdueChecks.length > 0
              ? 'Check soil before watering'
              : 'No overdue soil checks'
          }
          trend={overdueChecks.length > 0 ? 'Needs a check' : 'On track'}
          icon={BellRing}
          tone={overdueChecks.length > 0 ? 'blush' : 'earth'}
          delay={0.08}
        />
      </section>

      {/* Compact Two-Card Row: Care Summary + Small Recent Activity Preview (max 3) */}
      {plants.length === 0 ? (
        <section className="botanical-card p-8 text-center">
          <Sprout className="mx-auto h-8 w-8 text-[#275837]" />
          <h2 className="mt-3 font-display text-xl font-semibold text-[#163828]">
            Ready to start growing
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#526056]">
            Add a plant you already care for in My Garden, or browse Explore Plants to save
            something new.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link
              to="/plants"
              className="inline-flex items-center gap-1.5 rounded-2xl bg-[#163828] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#224F3A]"
            >
              <Plus className="h-3.5 w-3.5" />
              Open My Garden
            </Link>
            <Link
              to="/explore"
              className="inline-flex items-center gap-1.5 rounded-2xl bg-[#F3EDE1] px-5 py-2.5 text-xs font-semibold text-[#163828] transition hover:bg-[#E7DEC9]"
            >
              Explore Plants
            </Link>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Small Care Summary Card */}
          <section className="botanical-card flex flex-col justify-between p-6 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between pb-3">
                <h2 className="font-display text-lg font-semibold text-[#163828]">
                  Care Summary
                </h2>
                <Link
                  to="/reminders"
                  className="text-xs font-semibold text-[#275837] hover:underline"
                >
                  Open Reminders →
                </Link>
              </div>

              {overdueChecks.length === 0 && upcomingChecks.length === 0 ? (
                <div className="flex items-center gap-2.5 rounded-2xl bg-[#EEF3EC]/80 p-4 text-xs text-[#275837]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>No soil checks are due right now. Everyone looks comfortable.</span>
                </div>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {overdueChecks.length > 0 && (
                    <div className="rounded-2xl bg-[#FDF5F4] p-4 text-[#6E4541]">
                      <p className="font-semibold text-[#9B4F49]">
                        {overdueChecks.length}{' '}
                        {overdueChecks.length === 1 ? 'plant needs' : 'plants need'} a soil
                        check
                      </p>
                      <p className="mt-1 leading-relaxed">
                        {overdueChecks
                          .slice(0, 2)
                          .map((item) => item.plant_name)
                          .join(', ')}
                        {overdueChecks.length > 2
                          ? ` and ${overdueChecks.length - 2} more`
                          : ''}
                        . Feel the top layer of soil before watering.
                      </p>
                    </div>
                  )}

                  {upcomingChecks.length > 0 && (
                    <div className="rounded-2xl bg-[#F4EFE4]/75 p-4 text-[#3E3024]">
                      <p className="font-semibold">
                        {upcomingChecks.length} upcoming soil{' '}
                        {upcomingChecks.length === 1 ? 'check' : 'checks'}
                      </p>
                      <p className="mt-1 text-[#526056]">
                        Coming up soon:{' '}
                        {upcomingChecks
                          .slice(0, 2)
                          .map((item) => item.plant_name)
                          .join(', ')}
                        .
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            <Link
              to="/reminders"
              className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#EEF3EC] px-4 py-2.5 text-xs font-semibold text-[#163828] transition hover:bg-[#DCE7DA]"
            >
              View Care Reminders
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </section>

          {/* Small Recent Activity Preview (max 3 entries) */}
          <section className="botanical-card flex flex-col justify-between p-6 lg:col-span-7">
            <div>
              <div className="flex items-center justify-between pb-3">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-[#275837]" />
                  <h2 className="font-display text-lg font-semibold text-[#163828]">
                    Recent Activity
                  </h2>
                </div>
                <Link
                  to="/history"
                  className="text-xs font-semibold text-[#275837] hover:underline"
                >
                  View All →
                </Link>
              </div>

              {recentPreview.length === 0 ? (
                <div className="rounded-2xl bg-[#F4EFE4]/60 p-5 text-xs text-[#627B67]">
                  No activity logged yet. Record a watering, soil check, or photo on any
                  plant in My Garden.
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {recentPreview.slice(0, 3).map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-3 rounded-2xl bg-[#FAF7F0] px-4 py-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {item.plantId ? (
                            <Link
                              to={`/plants/${item.plantId}`}
                              className="font-semibold text-[#163828] hover:underline"
                            >
                              {item.plantName}
                            </Link>
                          ) : (
                            <span className="font-semibold text-[#163828]">
                              {item.plantName}
                            </span>
                          )}
                          <span className="rounded-full bg-[#EEF3EC] px-2 py-0.5 text-[10px] font-semibold capitalize text-[#275837]">
                            {item.typeLabel}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-[#526056]">{item.detail}</p>
                      </div>
                      <span className="shrink-0 text-[11px] text-[#78857B]">
                        {item.time}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <Link
              to="/history"
              className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#F4EFE4] px-4 py-2.5 text-xs font-semibold text-[#163828] transition hover:bg-[#E7DEC9]"
            >
              Open Full Garden History
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </section>
        </div>
      )}
    </div>
  );
}
