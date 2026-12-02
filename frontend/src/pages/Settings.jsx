import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Loader2,
  MapPin,
  Save,
  Server,
  Sliders,
  Sprout,
} from 'lucide-react';
import { usePlantCare } from '../hooks/usePlantCare';
import {
  fetchAiHealth,
  fetchBackendHealth,
  getApiErrorMessage,
} from '../services/api';

const GARDEN_TYPE_OPTIONS = [
  { value: 'indoor', label: 'Indoor / Windowsill' },
  { value: 'balcony', label: 'Balcony' },
  { value: 'rooftop', label: 'Rooftop' },
  { value: 'outdoor', label: 'Outdoor Yard / Patio' },
  { value: 'farm', label: 'Farm / Large Plot' },
];

const SUNLIGHT_OPTIONS = [
  { value: 'low', label: 'Mostly shade / low light' },
  { value: 'partial_shade', label: 'Part sun & part shade' },
  { value: 'medium', label: 'Medium indoor light' },
  { value: 'bright_indirect', label: 'Bright indirect sunlight' },
  { value: 'full_sun', label: 'Full direct sun' },
];

const SPACE_SIZE_OPTIONS = [
  { value: 'small', label: 'Small (a few pots or shelf)' },
  { value: 'medium', label: 'Medium (balcony, patio, or several rooms)' },
  { value: 'large', label: 'Large (yard, beds, or greenhouse)' },
  { value: 'acreage', label: 'Farm-scale / acreage' },
];

const EXPERIENCE_OPTIONS = [
  { value: 'beginner', label: 'Just starting out' },
  { value: 'intermediate', label: 'Some gardening experience' },
  { value: 'experienced', label: 'Experienced grower' },
];

const CARE_TIME_OPTIONS = [
  { value: 'low', label: 'A few minutes a week' },
  { value: 'moderate', label: '10–20 minutes every few days' },
  { value: 'high', label: 'Happy to check plants daily' },
];

const INTEREST_CATEGORIES = [
  { value: 'indoor', label: 'Indoor plants' },
  { value: 'outdoor', label: 'Outdoor plants' },
  { value: 'flowering', label: 'Flowering plants' },
  { value: 'vegetables', label: 'Vegetables' },
  { value: 'fruits', label: 'Fruits' },
  { value: 'herbs', label: 'Herbs' },
  { value: 'low_maintenance', label: 'Easy / low-care plants' },
];

export default function Settings({ section = 'all' }) {
  const showSetup = section === 'all' || section === 'setup';
  const showPreferences = section === 'all' || section === 'preferences';
  const { user, saveGrowingProfile, savePreferences } = usePlantCare();

  const [profileForm, setProfileForm] = useState({
    growing_region: '',
    space_type: 'indoor',
    sunlight_level: 'bright_indirect',
    available_space: 'medium',
    experience_level: 'beginner',
    care_time: 'moderate',
    preferred_categories: [],
  });

  const [prefForm, setPrefForm] = useState({
    temp_unit: 'C',
    language: 'en',
    notifications_enabled: true,
    reminders_enabled: true,
    reminder_frequency: 'daily',
  });

  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [prefError, setPrefError] = useState('');
  const [backendStatus, setBackendStatus] = useState(null);
  const [aiStatus, setAiStatus] = useState(null);

  useEffect(() => {
    if (!user) return;
    setProfileForm({
      growing_region: user.growing_region || '',
      space_type: user.space_type || 'indoor',
      sunlight_level: user.sunlight_level || 'bright_indirect',
      available_space: user.available_space || 'medium',
      experience_level: user.experience_level || 'beginner',
      care_time: user.care_time || 'moderate',
      preferred_categories: Array.isArray(user.preferred_categories)
        ? user.preferred_categories
        : [],
    });
    setPrefForm({
      temp_unit: user.temp_unit || 'C',
      language: user.language || 'en',
      notifications_enabled: user.notifications_enabled ?? true,
      reminders_enabled: user.reminders_enabled ?? true,
      reminder_frequency: user.reminder_frequency || 'daily',
    });
  }, [user]);

  useEffect(() => {
    fetchBackendHealth()
      .then((res) => setBackendStatus(res))
      .catch(() => setBackendStatus({ status: 'unreachable' }));
    fetchAiHealth()
      .then((res) => setAiStatus(res))
      .catch(() => setAiStatus({ status: 'unreachable' }));
  }, []);

  const toggleInterest = (category) => {
    setProfileForm((prev) => {
      const exists = prev.preferred_categories.includes(category);
      return {
        ...prev,
        preferred_categories: exists
          ? prev.preferred_categories.filter((c) => c !== category)
          : [...prev.preferred_categories, category],
      };
    });
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (savingProfile) return;
    setProfileError('');
    setSavingProfile(true);
    try {
      await saveGrowingProfile({
        growing_region: profileForm.growing_region.trim() || null,
        space_type: profileForm.space_type,
        sunlight_level: profileForm.sunlight_level,
        available_space: profileForm.available_space,
        experience_level: profileForm.experience_level,
        care_time: profileForm.care_time,
        preferred_categories: profileForm.preferred_categories,
      });
      toast.success('Your growing setup is saved!');
    } catch (err) {
      const msg = getApiErrorMessage(err, "Couldn't save your growing setup.");
      setProfileError(msg);
      toast.error(msg);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePreferences = async (e) => {
    e.preventDefault();
    if (savingPrefs) return;
    setPrefError('');
    setSavingPrefs(true);
    try {
      await savePreferences({
        temp_unit: prefForm.temp_unit,
        language: prefForm.language,
        notifications_enabled: Boolean(prefForm.notifications_enabled),
        reminders_enabled: Boolean(prefForm.reminders_enabled),
        reminder_frequency: prefForm.reminder_frequency,
      });
      toast.success('Your account preferences are saved!');
    } catch (err) {
      const msg = getApiErrorMessage(err, "Couldn't save your preferences.");
      setPrefError(msg);
      toast.error(msg);
    } finally {
      setSavingPrefs(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-7">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF3EC] px-3 py-1 text-[11px] font-semibold text-[#275837]">
          Account &amp; Space
        </span>
        <h1 className="mt-2 font-display text-2xl font-semibold text-[#163828] sm:text-3xl">
          {section === 'setup'
            ? 'Growing Setup'
            : section === 'preferences'
              ? 'Settings & Preferences'
              : 'Growing Setup & Settings'}
        </h1>
        <p className="mt-1 text-sm text-[#526056]">
          {section === 'setup'
            ? 'Describe your light, climate, and space so plant tips match your home or plot.'
            : section === 'preferences'
              ? 'Choose temperature units, language, and reminder preferences.'
              : 'Customize your growing profile and reminder preferences across devices.'}
        </p>
      </motion.div>

      {showPreferences && (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="botanical-card p-5">
          <p className="flex items-center gap-2 text-xs font-medium text-[#627B67]">
            <Server className="h-4 w-4 text-[#275837]" />
            Garden Connection
          </p>
          <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-[#163828]">
            <CheckCircle2
              className={`h-4 w-4 ${
                backendStatus?.status === 'ok' ? 'text-[#275837]' : 'text-[#9B4F49]'
              }`}
            />
            {backendStatus?.status === 'ok'
              ? 'Connected and saving plants'
              : backendStatus === null
                ? 'Checking...'
                : 'Offline right now'}
          </p>
        </div>

        <div className="botanical-card p-5">
          <p className="flex items-center gap-2 text-xs font-medium text-[#627B67]">
            <Sprout className="h-4 w-4 text-[#275837]" />
            Plant Helper Status
          </p>
          <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-[#163828]">
            <CheckCircle2
              className={`h-4 w-4 ${
                aiStatus?.configured ? 'text-[#275837]' : 'text-[#785F47]'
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
      )}

      {/* Growing Profile Form */}
      {showSetup && (
      <form onSubmit={handleSaveProfile} className="botanical-card space-y-5 p-6">
        <div className="border-b border-[#EAE2D3] pb-4">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-[#163828]">
            <MapPin className="h-4 w-4 text-[#275837]" />
            Your Growing Space
          </h2>
          <p className="mt-0.5 text-xs text-[#627B67]">
            Tailors suggestions to your climate, sunlight, and garden type.
          </p>
        </div>

        {profileError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl bg-[#FDF5F4] px-3.5 py-2.5 text-xs text-[#9B4F49] ring-1 ring-[#F2CFCB]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{profileError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label
              htmlFor="growing-region-input"
              className="mb-1 block text-xs font-medium text-[#526056]"
            >
              City or growing region
            </label>
            <input
              id="growing-region-input"
              type="text"
              maxLength={120}
              value={profileForm.growing_region}
              onChange={(e) =>
                setProfileForm({ ...profileForm, growing_region: e.target.value })
              }
              placeholder="e.g., Austin, TX or Pacific Northwest"
              className="botanical-input"
            />
          </div>

          <div>
            <label
              htmlFor="garden-type-select"
              className="mb-1 block text-xs font-medium text-[#526056]"
            >
              Garden type
            </label>
            <select
              id="garden-type-select"
              value={profileForm.space_type}
              onChange={(e) =>
                setProfileForm({ ...profileForm, space_type: e.target.value })
              }
              className="botanical-input"
            >
              {GARDEN_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="sunlight-select"
              className="mb-1 block text-xs font-medium text-[#526056]"
            >
              Available sunlight
            </label>
            <select
              id="sunlight-select"
              value={profileForm.sunlight_level}
              onChange={(e) =>
                setProfileForm({ ...profileForm, sunlight_level: e.target.value })
              }
              className="botanical-input"
            >
              {SUNLIGHT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="available-space-select"
              className="mb-1 block text-xs font-medium text-[#526056]"
            >
              Available space
            </label>
            <select
              id="available-space-select"
              value={profileForm.available_space}
              onChange={(e) =>
                setProfileForm({ ...profileForm, available_space: e.target.value })
              }
              className="botanical-input"
            >
              {SPACE_SIZE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="experience-select"
              className="mb-1 block text-xs font-medium text-[#526056]"
            >
              Gardening experience
            </label>
            <select
              id="experience-select"
              value={profileForm.experience_level}
              onChange={(e) =>
                setProfileForm({ ...profileForm, experience_level: e.target.value })
              }
              className="botanical-input"
            >
              {EXPERIENCE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="care-time-select"
              className="mb-1 block text-xs font-medium text-[#526056]"
            >
              Time you have for plant care
            </label>
            <select
              id="care-time-select"
              value={profileForm.care_time}
              onChange={(e) =>
                setProfileForm({ ...profileForm, care_time: e.target.value })
              }
              className="botanical-input"
            >
              {CARE_TIME_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-medium text-[#526056]">
            Plants you&apos;re most interested in growing
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {INTEREST_CATEGORIES.map((cat) => {
              const checked = profileForm.preferred_categories.includes(cat.value);
              return (
                <label
                  key={cat.value}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs font-medium transition ${
                    checked
                      ? 'bg-[#EEF3EC] text-[#163828] ring-1 ring-[#B8C9B1]'
                      : 'bg-[#F4EFE4]/60 text-[#526056] hover:bg-[#F4EFE4]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleInterest(cat.value)}
                    className="h-4 w-4 accent-[#275837]"
                  />
                  <span>{cat.label}</span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end border-t border-[#EAE2D3] pt-4">
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 rounded-2xl bg-[#163828] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#224F3A] disabled:opacity-60"
          >
            {savingProfile ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4 text-[#B5D6BC]" />
            )}
            {savingProfile ? 'Saving...' : 'Save Growing Setup'}
          </button>
        </div>
      </form>
      )}

      {/* Account Preferences Form */}
      {showPreferences && (
      <form onSubmit={handleSavePreferences} className="botanical-card space-y-5 p-6">
        <div className="border-b border-[#EAE2D3] pb-4">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-[#163828]">
            <Sliders className="h-4 w-4 text-[#275837]" />
            Language, Reminders &amp; Notifications
          </h2>
          <p className="mt-0.5 text-xs text-[#627B67]">
            Saved securely to your account across devices.
          </p>
        </div>

        {prefError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl bg-[#FDF5F4] px-3.5 py-2.5 text-xs text-[#9B4F49] ring-1 ring-[#F2CFCB]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{prefError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="temp-unit-select"
              className="mb-1 block text-xs font-medium text-[#526056]"
            >
              Show warmth in
            </label>
            <select
              id="temp-unit-select"
              value={prefForm.temp_unit}
              onChange={(e) =>
                setPrefForm({ ...prefForm, temp_unit: e.target.value })
              }
              className="botanical-input"
            >
              <option value="C">Celsius (°C)</option>
              <option value="F">Fahrenheit (°F)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="language-select"
              className="mb-1 block text-xs font-medium text-[#526056]"
            >
              Language
            </label>
            <select
              id="language-select"
              value={prefForm.language}
              onChange={(e) =>
                setPrefForm({ ...prefForm, language: e.target.value })
              }
              className="botanical-input"
            >
              <option value="en">English (Everyday)</option>
              <option value="en-us">English (US)</option>
              <option value="en-gb">English (UK)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="reminder-frequency-select"
              className="mb-1 block text-xs font-medium text-[#526056]"
            >
              Reminder schedule
            </label>
            <select
              id="reminder-frequency-select"
              value={prefForm.reminder_frequency}
              onChange={(e) =>
                setPrefForm({ ...prefForm, reminder_frequency: e.target.value })
              }
              className="botanical-input"
            >
              <option value="daily">Daily check-in</option>
              <option value="every_other_day">Every other day</option>
              <option value="weekly">Weekly summary</option>
              <option value="as_needed">Only when needed</option>
            </select>
          </div>
        </div>

        <div className="space-y-3">
          <label className="flex items-center justify-between rounded-2xl bg-[#F4EFE4]/65 p-4">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-semibold text-[#163828]">
                <Bell className="h-4 w-4 text-[#275837]" />
                Watering &amp; soil check reminders
              </p>
              <p className="text-xs text-[#526056]">
                Show reminders when any plant is ready for a soil check
              </p>
            </div>
            <input
              type="checkbox"
              checked={prefForm.reminders_enabled}
              onChange={(e) =>
                setPrefForm({ ...prefForm, reminders_enabled: e.target.checked })
              }
              className="h-4 w-4 accent-[#275837]"
            />
          </label>

          <label className="flex items-center justify-between rounded-2xl bg-[#F4EFE4]/65 p-4">
            <div>
              <p className="text-sm font-semibold text-[#163828]">
                Garden notifications
              </p>
              <p className="text-xs text-[#526056]">
                Receive helpful care nudges and plant checkup summaries
              </p>
            </div>
            <input
              type="checkbox"
              checked={prefForm.notifications_enabled}
              onChange={(e) =>
                setPrefForm({
                  ...prefForm,
                  notifications_enabled: e.target.checked,
                })
              }
              className="h-4 w-4 accent-[#275837]"
            />
          </label>
        </div>

        <div className="flex justify-end border-t border-[#EAE2D3] pt-4">
          <button
            type="submit"
            disabled={savingPrefs}
            className="inline-flex items-center gap-2 rounded-2xl bg-[#163828] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#224F3A] disabled:opacity-60"
          >
            {savingPrefs ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4 text-[#B5D6BC]" />
            )}
            {savingPrefs ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </form>
      )}
    </div>
  );
}
