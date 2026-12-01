import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Droplets, Loader2 } from 'lucide-react';
import { usePlantCare } from '../hooks/usePlantCare';

const timeframes = [
  { key: '24H', label: 'Today' },
  { key: '7D', label: 'This week' },
  { key: 'ALL', label: 'All' },
];

function formatChartTime(isoString, index) {
  if (!isoString) return `#${index + 1}`;
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return `#${index + 1}`;
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function CustomTooltip({ active, payload }) {
  if (!active || !payload || !payload.length) return null;
  const point = payload[0].payload;

  return (
    <div className="rounded-xl border border-emerald-100 bg-white px-3.5 py-2.5 shadow-lg">
      <p className="text-xs font-semibold text-slate-800">{point.time}</p>
      <p className="mt-1 text-xs text-emerald-700">
        Soil wetness: <strong>{point.moisture}%</strong>
      </p>
      <p className="text-[11px] text-slate-500">
        Happy range: {point.optimalMin}–{point.optimalMax}% • Room warmth:{' '}
        {point.temp}°C
      </p>
      <p className="mt-0.5 text-[10px] font-medium text-slate-400">
        {point.source === 'simulated' ? 'Practice check-in' : 'Saved check-in'}
      </p>
    </div>
  );
}

export default function MoistureChart({ plant, readings: propReadings }) {
  const [range, setRange] = useState('ALL');
  const { sensorHistoryMap, sensorLoadingId } = usePlantCare();

  const rawReadings = useMemo(
    () => propReadings ?? sensorHistoryMap[plant?.id] ?? [],
    [propReadings, sensorHistoryMap, plant?.id]
  );

  const data = useMemo(() => {
    if (!plant || !rawReadings.length) return [];

    const sorted = [...rawReadings].sort(
      (a, b) => Date.parse(a.recorded_at || '') - Date.parse(b.recorded_at || '')
    );

    const nowMs = Date.now();
    const filtered = sorted.filter((r) => {
      if (range === 'ALL') return true;
      const ts = Date.parse(r.recorded_at || '');
      if (Number.isNaN(ts)) return true;
      const windowMs = range === '24H' ? 24 * 3600000 : 7 * 24 * 3600000;
      return nowMs - ts <= windowMs;
    });

    const sourceList = filtered.length > 0 ? filtered : sorted.slice(-12);
    return sourceList.map((r, idx) => ({
      time: formatChartTime(r.recorded_at, idx),
      moisture: Number(r.moisture),
      optimalMin: plant.optimalMoisture[0],
      optimalMax: plant.optimalMoisture[1],
      temp: Number(r.temperature ?? plant.temperature),
      source: r.source || 'real',
    }));
  }, [plant, rawReadings, range]);

  if (!plant) return null;

  const isLoading = sensorLoadingId === plant.id && data.length === 0;

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.05 }}
      className="rounded-2xl border border-emerald-100/90 bg-white p-5 shadow-card sm:p-6"
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Droplets className="h-4 w-4" />
            </span>
            <h2 className="text-base font-bold text-slate-900 sm:text-lg">
              How wet has the soil been?
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            History for <strong>{plant.name}</strong> • Happy range{' '}
            {plant.optimalMoisture[0]}%–{plant.optimalMoisture[1]}% ({data.length}{' '}
            check-ins)
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-emerald-100 bg-[#f5f8f6] p-1">
          {timeframes.map((tf) => (
            <button
              key={tf.key}
              type="button"
              onClick={() => setRange(tf.key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                range === tf.key
                  ? 'bg-forest-800 text-white shadow-sm'
                  : 'text-slate-600 hover:text-forest-900'
              }`}
            >
              {tf.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="flex h-64 items-center justify-center gap-2 text-xs text-slate-500 sm:h-72">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
          Loading soil history...
        </div>
      ) : data.length === 0 ? (
        <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-emerald-200 bg-[#f8fbf9] px-4 text-center sm:h-72">
          <Droplets className="h-7 w-7 text-emerald-500" />
          <p className="mt-2 text-sm font-semibold text-slate-800">
            No soil history yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Give your plant a drink or check back later to see how the soil dries over time.
          </p>
        </div>
      ) : (
        <div className="h-64 w-full sm:h-72">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={data}
              margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
            >
              <defs>
                <linearGradient id="moistureFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.32} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#e2ece6"
              />
              <XAxis
                dataKey="time"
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
              <Tooltip content={<CustomTooltip />} />
              <ReferenceLine
                y={plant.optimalMoisture[0]}
                stroke="#f59e0b"
                strokeDasharray="4 4"
              />
              <ReferenceLine
                y={plant.optimalMoisture[1]}
                stroke="#059669"
                strokeDasharray="4 4"
              />
              <Area
                type="monotone"
                dataKey="moisture"
                stroke="#059669"
                strokeWidth={2.5}
                fill="url(#moistureFill)"
                activeDot={{ r: 5, fill: '#059669', stroke: '#fff', strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </motion.section>
  );
}
