import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import { Bell, CheckCircle2, Save, Server, Sliders, Sprout } from 'lucide-react';
import { fetchAiHealth, fetchBackendHealth } from '../services/api';

const SETTINGS_STORAGE_KEY = 'plant_care_preferences';

const defaultSettings = {
  moistureThreshold: 38,
  tempUnit: 'C',
  dailyAlerts: true,
  aiAutoRecommendations: true,
  scanIntervalMins: 30,
};

export default function Settings() {
  const [settings, setSettings] = useState(() => {
    try {
      const saved = localStorage.getItem(SETTINGS_STORAGE_KEY);
      return saved ? { ...defaultSettings, ...JSON.parse(saved) } : defaultSettings;
    } catch {
      return defaultSettings;
    }
  });
  const [backendStatus, setBackendStatus] = useState(null);
  const [aiStatus, setAiStatus] = useState(null);

  useEffect(() => {
    fetchBackendHealth()
      .then((res) => setBackendStatus(res))
      .catch(() => setBackendStatus({ status: 'unreachable' }));
    fetchAiHealth()
      .then((res) => setAiStatus(res))
      .catch(() => setAiStatus({ status: 'unreachable' }));
  }, []);

  const handleSave = (e) => {
    e.preventDefault();
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
    toast.success('Your garden preferences are saved');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <h1 className="text-2xl font-bold text-slate-900">
          Reminders &amp; Settings
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Choose when we remind you to water and see if your garden helper is online.
        </p>
      </motion.div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-card">
          <p className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Server className="h-4 w-4 text-emerald-600" />
            Garden Connection
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <CheckCircle2
              className={`h-4 w-4 ${
                backendStatus?.status === 'ok'
                  ? 'text-emerald-600'
                  : 'text-amber-500'
              }`}
            />
            {backendStatus?.status === 'ok'
              ? 'Connected and saving plants'
              : backendStatus === null
                ? 'Checking...'
                : 'Offline right now'}
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-card">
          <p className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Sprout className="h-4 w-4 text-emerald-600" />
            Smart Plant Helper
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <CheckCircle2
              className={`h-4 w-4 ${
                aiStatus?.configured ? 'text-emerald-600' : 'text-amber-500'
              }`}
            />
            {aiStatus?.configured
              ? 'Online and ready to help'
              : aiStatus === null
                ? 'Checking...'
                : 'Using built-in care guide'}
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-6 rounded-2xl border border-emerald-100 bg-white p-6 shadow-card"
      >
        <div className="space-y-4 border-b border-slate-100 pb-6">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Sliders className="h-4 w-4 text-emerald-600" />
            Soil &amp; Temperature Preferences
          </h2>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-700">
              <label htmlFor="moisture-threshold-range">
                Remind me to water when soil drops below
              </label>
              <span className="text-emerald-700">
                {settings.moistureThreshold}%
              </span>
            </div>
            <input
              id="moisture-threshold-range"
              type="range"
              min="20"
              max="60"
              value={settings.moistureThreshold}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  moistureThreshold: Number(e.target.value),
                })
              }
              className="w-full accent-emerald-600"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="temp-unit-select"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                Show room warmth in
              </label>
              <select
                id="temp-unit-select"
                value={settings.tempUnit}
                onChange={(e) =>
                  setSettings({ ...settings, tempUnit: e.target.value })
                }
                className="w-full rounded-xl border border-emerald-100 bg-[#f8fbf9] px-3.5 py-2 text-sm focus:border-emerald-400 focus:outline-none"
              >
                <option value="C">Celsius (°C)</option>
                <option value="F">Fahrenheit (°F)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="check-cadence-select"
                className="mb-1 block text-xs font-semibold text-slate-700"
              >
                How often to check your plants
              </label>
              <select
                id="check-cadence-select"
                value={settings.scanIntervalMins}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    scanIntervalMins: Number(e.target.value),
                  })
                }
                className="w-full rounded-xl border border-emerald-100 bg-[#f8fbf9] px-3.5 py-2 text-sm focus:border-emerald-400 focus:outline-none"
              >
                <option value={15}>Every 15 minutes</option>
                <option value={30}>Every 30 minutes</option>
                <option value={60}>Every 60 minutes</option>
              </select>
            </div>
          </div>
        </div>

        <div className="space-y-3 border-b border-slate-100 pb-6">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Bell className="h-4 w-4 text-emerald-600" />
            Watering Reminders &amp; Tips
          </h2>

          <label className="flex items-center justify-between rounded-xl bg-[#f8fbf9] p-3.5">
            <div>
              <p className="text-sm font-semibold text-slate-800">
                Daily watering summary
              </p>
              <p className="text-xs text-slate-500">
                Show a morning list of plants that need a drink
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.dailyAlerts}
              onChange={(e) =>
                setSettings({ ...settings, dailyAlerts: e.target.checked })
              }
              className="h-4 w-4 accent-emerald-600"
            />
          </label>

          <label className="flex items-center justify-between rounded-xl bg-[#f8fbf9] p-3.5">
            <div>
              <p className="text-sm font-semibold text-slate-800">
                Early watering tips
              </p>
              <p className="text-xs text-slate-500">
                Let me know before soil gets too dry
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.aiAutoRecommendations}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  aiAutoRecommendations: e.target.checked,
                })
              }
              className="h-4 w-4 accent-emerald-600"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <Sprout className="h-4 w-4 text-emerald-600" />
            Saved on this browser
          </span>
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-forest-800 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-forest-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          >
            <Save className="h-4 w-4 text-emerald-300" />
            Save Preferences
          </button>
        </div>
      </form>
    </div>
  );
}
