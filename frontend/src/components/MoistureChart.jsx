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
    <div className="rounded-2xl bg-[#FFFDF9] px-3.5 py-2.5 shadow-lg ring-1 ring-[#E2DACB]">
      <p className="text-xs font-semibold text-[#1C2A22]">{point.time}</p>
      <p className="mt-1 text-xs text-[#275837]">
        Estimated soil level: <strong>{point.moisture}%</strong>
      </p>
      <p className="text-[11px] text-[#6B766E]">
        Comfort range: {point.optimalMin}–{point.optimalMax}%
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
      className="botanical-card p-5 sm:p-6"
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EEF3EC] text-[#275837]">
              <Droplets className="h-4 w-4" />
            </span>
            <h2 className="font-display text-lg font-semibold text-[#163828]">
              Care &amp; Watering Rhythm
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#627B67]">
            Recorded check-in trend for <strong>{plant.name}</strong> ({data.length} entries)
          </p>
        </div>

        <div className="inline-flex rounded-2xl bg-[#F3EDE1] p-1">
          {timeframes.map((tf) => (
            <button
              key={tf.key}
              type="button"
              onClick={() => setRange(tf.key)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                range === tf.key
                  ? 'bg-[#163828] text-white shadow-soft'
                  : 'text-[#526056] hover:text-[#163828]'
              }`}
            >
              {tf.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="flex h-60 items-center justify-center gap-2 text-xs text-[#627B67]">
          <Loader2 className="h-4 w-4 animate-spin text-[#275837]" />
          Loading watering rhythm...
        </div>
      ) : data.length === 0 ? (
        <div className="flex h-60 flex-col items-center justify-center rounded-2xl bg-[#F4EFE4]/60 px-4 text-center">
          <Droplets className="h-7 w-7 text-[#49614E]" />
          <p className="mt-2 text-sm font-semibold text-[#1C2A22]">
            No history logged yet
          </p>
          <p className="mt-1 text-xs text-[#6B766E]">
            Log a watering or soil check to start tracking how this plant behaves over time.
          </p>
        </div>
      ) : (
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={data}
              margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
            >
              <defs>
                <linearGradient id="moistureFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#397049" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#397049" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#EAE2D3"
              />
              <XAxis
                dataKey="time"
                tick={{ fill: '#6B766E', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                domain={[0, 100]}
                tick={{ fill: '#6B766E', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                unit="%"
              />
              <Tooltip content={<CustomTooltip />} />
              <ReferenceLine
                y={plant.optimalMoisture[0]}
                stroke="#C5756E"
                strokeDasharray="4 4"
              />
              <ReferenceLine
                y={plant.optimalMoisture[1]}
                stroke="#397049"
                strokeDasharray="4 4"
              />
              <Area
                type="monotone"
                dataKey="moisture"
                stroke="#275837"
                strokeWidth={2.25}
                fill="url(#moistureFill)"
                activeDot={{ r: 5, fill: '#163828', stroke: '#FAF7F0', strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </motion.section>
  );
}
