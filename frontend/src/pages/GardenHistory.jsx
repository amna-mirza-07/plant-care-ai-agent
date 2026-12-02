import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Camera,
  ClipboardCheck,
  Droplets,
  HeartPulse,
  History,
  Leaf,
  Loader2,
  Scissors,
  Sparkles,
  Sprout,
  Sun,
  Thermometer,
} from 'lucide-react';
import PlantImage from '../components/PlantImage';
import { usePlantCare } from '../hooks/usePlantCare';
import { fetchPlantActivities } from '../services/api';

const ACTIVITY_FILTERS = [
  { key: 'all', label: 'All activities' },
  { key: 'watering', label: 'Watering' },
  { key: 'soil_check', label: 'Soil checks' },
  { key: 'plant_updates', label: 'Plant updates' },
  { key: 'photo', label: 'Photos' },
  { key: 'other_care', label: 'Other care' },
];

const ACTIVITY_META = {
  watering: {
    label: 'Watering',
    icon: Droplets,
    badge: 'bg-[#163828] text-[#FFFDF9]',
    iconWrap: 'bg-[#EEF3EC] text-[#275837]',
  },
  soil_check: {
    label: 'Soil check',
    icon: ClipboardCheck,
    badge: 'bg-[#EEF3EC] text-[#275837]',
    iconWrap: 'bg-[#EEF3EC] text-[#275837]',
  },
  condition_update: {
    label: 'Condition update',
    icon: HeartPulse,
    badge: 'bg-[#FDF5F4] text-[#9B4F49]',
    iconWrap: 'bg-[#FDF5F4] text-[#9B4F49]',
  },
  temperature_update: {
    label: 'Temperature update',
    icon: Thermometer,
    badge: 'bg-[#EFE8DC] text-[#5E4B3B]',
    iconWrap: 'bg-[#EFE8DC] text-[#5E4B3B]',
  },
  sunlight_observation: {
    label: 'Sunlight observation',
    icon: Sun,
    badge: 'bg-[#EFE8DC] text-[#5E4B3B]',
    iconWrap: 'bg-[#EFE8DC] text-[#9B4F49]',
  },
  fertilizing: {
    label: 'Fertilizing',
    icon: Sparkles,
    badge: 'bg-[#EEF3EC] text-[#1D452B]',
    iconWrap: 'bg-[#EEF3EC] text-[#275837]',
  },
  pruning: {
    label: 'Pruning',
    icon: Scissors,
    badge: 'bg-[#EFE8DC] text-[#5E4B3B]',
    iconWrap: 'bg-[#EFE8DC] text-[#5E4B3B]',
  },
  photo: {
    label: 'Photo upload',
    icon: Camera,
    badge: 'bg-[#FDF5F4] text-[#9B4F49]',
    iconWrap: 'bg-[#FDF5F4] text-[#9B4F49]',
  },
  observation: {
    label: 'Observation',
    icon: Leaf,
    badge: 'bg-[#F4EFE4] text-[#3E3024]',
    iconWrap: 'bg-[#F4EFE4] text-[#3E3024]',
  },
};

function matchesFilter(activityType, filterKey) {
  if (filterKey === 'all') return true;
  if (filterKey === 'watering') return activityType === 'watering';
  if (filterKey === 'soil_check') return activityType === 'soil_check';
  if (filterKey === 'photo') return activityType === 'photo';
  if (filterKey === 'plant_updates') {
    return [
      'condition_update',
      'temperature_update',
      'sunlight_observation',
      'observation',
    ].includes(activityType);
  }
  if (filterKey === 'other_care') {
    return ['fertilizing', 'pruning'].includes(activityType);
  }
  return true;
}

function formatDateTime(isoString) {
  if (!isoString) return 'Recently';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return 'Recently';
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function GardenHistory() {
  const { plants, gardenMonitoring, careActions, loading: gardenLoading } = usePlantCare();
  const [selectedPlantId, setSelectedPlantId] = useState('all');
  const [activeFilter, setActiveFilter] = useState('all');
  const [rawActivities, setRawActivities] = useState([]);
  const [fetching, setFetching] = useState(false);

  const plantById = useMemo(() => {
    const map = {};
    for (const p of plants) {
      map[p.id] = p;
    }
    return map;
  }, [plants]);

  useEffect(() => {
    let cancelled = false;

    async function loadHistory() {
      if (plants.length === 0) {
        setRawActivities([]);
        return;
      }
      setFetching(true);
      try {
        let fetched = [];
        if (selectedPlantId !== 'all') {
          const res = await fetchPlantActivities(Number(selectedPlantId), 200);
          fetched = res.activities || [];
        } else {
          const responses = await Promise.all(
            plants.map((p) => fetchPlantActivities(p.id, 100).catch(() => ({ activities: [] })))
          );
          const deduped = new Map();
          for (const row of gardenMonitoring?.recent_activities || []) {
            deduped.set(row.id, row);
          }
          for (const res of responses) {
            for (const row of res.activities || []) {
              deduped.set(row.id, row);
            }
          }
          fetched = Array.from(deduped.values());
        }

        if (!cancelled) {
          setRawActivities(fetched);
        }
      } finally {
        if (!cancelled) setFetching(false);
      }
    }

    loadHistory();
    return () => {
      cancelled = true;
    };
  }, [selectedPlantId, plants, gardenMonitoring?.recent_activities]);

  // Merge any older CareActions that don't have a matching PlantActivity (legacy seeded rows)
  const timelineItems = useMemo(() => {
    const baseItems = rawActivities.map((act) => ({
      id: `pa-${act.id}`,
      plantId: act.plant_id,
      plantName: act.plant_name || plantById[act.plant_id]?.name || `Plant #${act.plant_id}`,
      activityType: act.activity_type,
      summary: act.summary,
      details: act.details_json || {},
      occurredAt: act.occurred_at,
    }));

    const relevantCareActions =
      selectedPlantId === 'all'
        ? careActions
        : careActions.filter((c) => c.plant_id === Number(selectedPlantId));

    for (const care of relevantCareActions) {
      const normalizedType = care.action_type === 'water' ? 'watering' : care.action_type;
      const careTs = Date.parse(care.created_at || '') || 0;
      const alreadyCovered = baseItems.some((item) => {
        if (item.plantId !== care.plant_id || item.activityType !== normalizedType) {
          return false;
        }
        const itemTs = Date.parse(item.occurredAt || '') || 0;
        return Math.abs(itemTs - careTs) < 120000;
      });

      if (!alreadyCovered) {
        baseItems.push({
          id: `ca-${care.id}`,
          plantId: care.plant_id,
          plantName:
            care.plant_name || plantById[care.plant_id]?.name || `Plant #${care.plant_id}`,
          activityType: normalizedType,
          summary: care.description,
          details: {},
          occurredAt: care.created_at,
        });
      }
    }

    return baseItems
      .filter((item) => matchesFilter(item.activityType, activeFilter))
      .sort((a, b) => {
        const ta = Date.parse(a.occurredAt || '') || 0;
        const tb = Date.parse(b.occurredAt || '') || 0;
        return tb - ta;
      });
  }, [rawActivities, careActions, selectedPlantId, activeFilter, plantById]);

  if (gardenLoading && plants.length === 0) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-[#627B67]">
        <Loader2 className="h-5 w-5 animate-spin text-[#275837]" />
        Opening your garden history...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-wrap items-end justify-between gap-4"
      >
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF3EC] px-3 py-1 text-[11px] font-semibold text-[#275837]">
            <History className="h-3.5 w-3.5" />
            Chronological Log
          </span>
          <h1 className="mt-2 font-display text-2xl font-semibold text-[#163828] sm:text-3xl">
            Garden History
          </h1>
          <p className="mt-1 text-sm text-[#526056]">
            Every watering, soil check, condition update, photo, and care note you&apos;ve
            recorded.
          </p>
        </div>

        <select
          aria-label="Filter history by plant"
          value={selectedPlantId}
          onChange={(e) => setSelectedPlantId(e.target.value)}
          className="rounded-2xl border border-[#DFD6C5] bg-[#FFFDF9] px-4 py-2.5 text-xs font-semibold text-[#1C2A22] focus:border-[#397049] focus:outline-none"
        >
          <option value="all">All plants ({plants.length})</option>
          {plants.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </motion.div>

      {/* Activity Category Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-[#FFFDF9] p-3.5 shadow-soft ring-1 ring-[#EAE2D3]/80">
        <div
          role="group"
          aria-label="Filter activities by type"
          className="flex flex-wrap gap-1.5"
        >
          {ACTIVITY_FILTERS.map((filter) => (
            <button
              key={filter.key}
              type="button"
              aria-pressed={activeFilter === filter.key}
              onClick={() => setActiveFilter(filter.key)}
              className={`rounded-2xl px-3.5 py-2 text-xs font-semibold transition ${
                activeFilter === filter.key
                  ? 'bg-[#163828] text-[#FFFDF9]'
                  : 'bg-[#F4EFE4]/60 text-[#526056] hover:bg-[#EEF3EC]'
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>

        <span className="px-2 text-xs font-medium text-[#627B67]">
          {timelineItems.length}{' '}
          {timelineItems.length === 1 ? 'activity' : 'activities'}
        </span>
      </div>

      {plants.length === 0 ? (
        <div className="botanical-card p-10 text-center">
          <Sprout className="mx-auto h-8 w-8 text-[#275837]" />
          <h2 className="mt-3 font-display text-lg font-semibold text-[#163828]">
            No garden history yet
          </h2>
          <p className="mt-1 text-xs text-[#627B67]">
            Add a plant to My Garden first, then log waterings, soil checks, and photos.
          </p>
          <Link
            to="/plants"
            className="mt-4 inline-flex items-center gap-1.5 rounded-2xl bg-[#163828] px-4 py-2 text-xs font-semibold text-white"
          >
            Go to My Garden
          </Link>
        </div>
      ) : fetching && timelineItems.length === 0 ? (
        <div className="flex min-h-[220px] items-center justify-center gap-2 text-sm text-[#627B67]">
          <Loader2 className="h-5 w-5 animate-spin text-[#275837]" />
          Loading activity timeline...
        </div>
      ) : timelineItems.length === 0 ? (
        <div className="botanical-card p-10 text-center">
          <History className="mx-auto h-7 w-7 text-[#627B67]" />
          <h2 className="mt-3 font-display text-lg font-semibold text-[#163828]">
            No matching activities
          </h2>
          <p className="mt-1 text-xs text-[#627B67]">
            Try choosing All activities or selecting another plant above.
          </p>
        </div>
      ) : (
        <section className="botanical-card p-5 sm:p-6">
          <ul className="space-y-3">
            {timelineItems.map((item) => {
              const meta = ACTIVITY_META[item.activityType] || ACTIVITY_META.observation;
              const Icon = meta.icon;
              const plant = plantById[item.plantId];
              const details = item.details || {};
              const noteText =
                typeof details.note === 'string' && details.note.trim()
                  ? details.note.trim()
                  : null;
              const extraParts = [];
              if (details.amount_ml) {
                extraParts.push(`${Math.round(details.amount_ml)} ml`);
              }
              if (details.soil_condition_label_before) {
                extraParts.push(`Before: ${details.soil_condition_label_before}`);
              }

              return (
                <li
                  key={item.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl bg-[#FAF7F0] p-4 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3.5">
                    <Link to={`/plants/${item.plantId}`} className="shrink-0">
                      <PlantImage
                        src={plant?.photoUrl}
                        alt={item.plantName}
                        fallbackLabel=""
                        className="h-12 w-12 rounded-xl ring-1 ring-[#E7DEC9]"
                      />
                    </Link>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/plants/${item.plantId}`}
                          className="text-sm font-semibold text-[#163828] hover:underline"
                        >
                          {item.plantName}
                        </Link>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${meta.badge}`}
                        >
                          <Icon className="h-3 w-3" />
                          {meta.label}
                        </span>
                      </div>

                      <p className="mt-1 text-xs leading-relaxed text-[#1C2A22]">
                        {item.summary}
                      </p>

                      {(noteText || extraParts.length > 0) && (
                        <p className="mt-1 text-[11px] text-[#627B67]">
                          {extraParts.length > 0 ? extraParts.join(' • ') : ''}
                          {extraParts.length > 0 && noteText && noteText !== item.summary
                            ? ' • '
                            : ''}
                          {noteText && noteText !== item.summary ? `Note: ${noteText}` : ''}
                        </p>
                      )}
                    </div>
                  </div>

                  <span className="shrink-0 text-[11px] font-medium text-[#78857B]">
                    {formatDateTime(item.occurredAt)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
