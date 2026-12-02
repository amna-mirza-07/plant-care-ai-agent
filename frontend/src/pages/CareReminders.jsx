import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Droplets,
  HeartPulse,
  Loader2,
  Sprout,
  X,
} from 'lucide-react';
import PlantImage from '../components/PlantImage';
import {
  PLANT_CONDITION_LABELS,
  SOIL_CONDITION_LABELS,
  usePlantCare,
} from '../hooks/usePlantCare';
import { checkInGardenPlant, getApiErrorMessage } from '../services/api';

function formatShortDate(iso) {
  if (!iso) return 'Soon';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Soon';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function CareReminders() {
  const {
    plants,
    alerts,
    gardenMonitoring,
    loading,
    busyPlantIds,
    refreshAll,
    waterPlant,
    resolveAlertItem,
  } = usePlantCare();

  const [quickTask, setQuickTask] = useState(null); // { mode: 'soil' | 'condition', plant }
  const [soilChoice, setSoilChoice] = useState('slightly_moist');
  const [conditionChoice, setConditionChoice] = useState('healthy');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const overdueChecks = gardenMonitoring?.overdue_checks || [];
  const upcomingChecks = gardenMonitoring?.upcoming_checks || [];
  const openAlerts = alerts.filter((a) => !a.is_resolved);
  const attentionPlants = plants.filter(
    (p) =>
      p.status === 'Attention' ||
      ['drooping', 'yellowing_leaves', 'brown_tips', 'pest_signs'].includes(
        p.plantCondition
      )
  );

  const openSoilModal = (plant) => {
    setSoilChoice(plant.soilCondition || 'slightly_moist');
    setNote('');
    setQuickTask({ mode: 'soil', plant });
  };

  const openConditionModal = (plant) => {
    setConditionChoice(plant.plantCondition || 'healthy');
    setNote('');
    setQuickTask({ mode: 'condition', plant });
  };

  const handleSaveQuickTask = async (e) => {
    e.preventDefault();
    if (!quickTask?.plant || saving) return;
    setSaving(true);
    try {
      if (quickTask.mode === 'soil') {
        await checkInGardenPlant(quickTask.plant.id, {
          activity_type: 'soil_check',
          soil_condition: soilChoice,
          ...(note.trim() ? { note: note.trim() } : {}),
        });
        toast.success(`Soil check saved for ${quickTask.plant.name}`);
      } else {
        await checkInGardenPlant(quickTask.plant.id, {
          activity_type: 'condition_update',
          plant_condition: conditionChoice,
          ...(note.trim() ? { note: note.trim() } : {}),
        });
        toast.success(`Condition updated for ${quickTask.plant.name}`);
      }
      setQuickTask(null);
      await refreshAll({ silent: true });
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't save that update right now."));
    } finally {
      setSaving(false);
    }
  };

  if (loading && plants.length === 0) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-[#627B67]">
        <Loader2 className="h-5 w-5 animate-spin text-[#275837]" />
        Checking your care reminders...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-7">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-wrap items-end justify-between gap-4"
      >
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FDF5F4] px-3 py-1 text-[11px] font-semibold text-[#9B4F49]">
            <BellRing className="h-3.5 w-3.5" />
            Soil Checks &amp; Attention
          </span>
          <h1 className="mt-2 font-display text-2xl font-semibold text-[#163828] sm:text-3xl">
            Care Reminders
          </h1>
          <p className="mt-1 text-sm text-[#526056]">
            Reminders prompt you to check the soil and leaves before deciding whether to water.
          </p>
        </div>

        <Link
          to="/plants"
          className="inline-flex items-center gap-1.5 rounded-2xl bg-[#163828] px-4 py-2.5 text-xs font-semibold text-[#FFFDF9] transition hover:bg-[#224F3A]"
        >
          Open My Garden
          <ArrowRight className="h-3.5 w-3.5 text-[#B5D6BC]" />
        </Link>
      </motion.div>

      {plants.length === 0 ? (
        <div className="botanical-card p-10 text-center">
          <Sprout className="mx-auto h-8 w-8 text-[#275837]" />
          <h2 className="mt-3 font-display text-lg font-semibold text-[#163828]">
            No plants in My Garden yet
          </h2>
          <p className="mt-1 text-xs text-[#627B67]">
            Add a plant in My Garden or Explore Plants to start tracking care reminders.
          </p>
          <Link
            to="/explore"
            className="mt-4 inline-flex items-center gap-1.5 rounded-2xl bg-[#163828] px-4 py-2 text-xs font-semibold text-white"
          >
            Explore Plants
          </Link>
        </div>
      ) : (
        <>
          {/* Overdue Soil Checks */}
          <section className="botanical-card p-6">
            <div className="flex items-center justify-between pb-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#163828]">
                  Overdue Soil Checks
                </h2>
                <p className="text-xs text-[#627B67]">
                  Feel the top 2–3 cm of soil first to check whether watering is needed
                </p>
              </div>
              <span className="rounded-full bg-[#FDF5F4] px-3 py-1 text-xs font-semibold text-[#9B4F49]">
                {overdueChecks.length} due
              </span>
            </div>

            {overdueChecks.length === 0 ? (
              <div className="flex items-center gap-2.5 rounded-2xl bg-[#EEF3EC]/70 p-4 text-xs text-[#275837]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>No overdue soil checks right now.</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {overdueChecks.map((item) => {
                  const matchedPlant = plants.find((p) => p.id === item.plant_id);
                  return (
                    <div
                      key={item.plant_id}
                      className="flex flex-col justify-between gap-4 rounded-2xl bg-[#FDF5F4]/75 p-4 ring-1 ring-[#F2CFCB]/70"
                    >
                      <div className="flex items-start gap-3.5">
                        <Link to={`/plants/${item.plant_id}`} className="shrink-0">
                          <PlantImage
                            src={item.photo_url || matchedPlant?.photoUrl}
                            alt={item.plant_name}
                            fallbackLabel=""
                            className="h-16 w-16 rounded-xl ring-1 ring-[#E7DEC9]"
                          />
                        </Link>
                        <div className="min-w-0">
                          <Link
                            to={`/plants/${item.plant_id}`}
                            className="text-sm font-semibold text-[#163828] hover:underline"
                          >
                            {item.plant_name}
                          </Link>
                          <p className="mt-1 text-xs leading-relaxed text-[#526056]">
                            {item.reminder_message}
                          </p>
                          <p className="mt-1 text-[11px] text-[#78857B]">
                            Last watered: {item.elapsed_watering_label}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {matchedPlant && (
                          <>
                            <button
                              type="button"
                              onClick={() => openSoilModal(matchedPlant)}
                              className="inline-flex items-center gap-1 rounded-xl bg-[#163828] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#224F3A]"
                            >
                              <ClipboardCheck className="h-3 w-3 text-[#B5D6BC]" />
                              Check soil
                            </button>
                            <button
                              type="button"
                              onClick={() => openConditionModal(matchedPlant)}
                              className="inline-flex items-center gap-1 rounded-xl bg-[#FFFDF9] px-3 py-1.5 text-[11px] font-semibold text-[#3E3024] ring-1 ring-[#E2DACB]"
                            >
                              <HeartPulse className="h-3 w-3 text-[#9B4F49]" />
                              Update condition
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={Boolean(busyPlantIds[item.plant_id])}
                          onClick={() => waterPlant(item.plant_id)}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#EEF3EC] px-3 py-1.5 text-[11px] font-semibold text-[#275837] hover:bg-[#DCE7DA]"
                        >
                          <Droplets className="h-3 w-3" />
                          Record watering
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Upcoming Soil Checks & Plants Requiring Attention */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="botanical-card p-6">
              <div className="flex items-center justify-between pb-4">
                <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-[#163828]">
                  <CalendarClock className="h-4 w-4 text-[#275837]" />
                  Upcoming Soil Checks
                </h2>
                <span className="rounded-full bg-[#EEF3EC] px-2.5 py-0.5 text-xs font-semibold text-[#275837]">
                  {upcomingChecks.length}
                </span>
              </div>

              {upcomingChecks.length === 0 ? (
                <p className="rounded-2xl bg-[#F4EFE4]/60 p-4 text-xs text-[#627B67]">
                  No upcoming soil checks due within the next day.
                </p>
              ) : (
                <ul className="space-y-3">
                  {upcomingChecks.map((item) => {
                    const matchedPlant = plants.find((p) => p.id === item.plant_id);
                    return (
                      <li
                        key={item.plant_id}
                        className="flex items-center justify-between gap-3 rounded-2xl bg-[#FAF7F0] p-3.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <PlantImage
                            src={item.photo_url || matchedPlant?.photoUrl}
                            alt={item.plant_name}
                            fallbackLabel=""
                            className="h-11 w-11 shrink-0 rounded-xl ring-1 ring-[#E7DEC9]"
                          />
                          <div className="min-w-0">
                            <Link
                              to={`/plants/${item.plant_id}`}
                              className="font-semibold text-[#163828] hover:underline"
                            >
                              {item.plant_name}
                            </Link>
                            <p className="mt-0.5 text-[#526056]">
                              Check soil around {formatShortDate(item.next_check_at)}
                            </p>
                          </div>
                        </div>
                        {matchedPlant && (
                          <button
                            type="button"
                            onClick={() => openSoilModal(matchedPlant)}
                            className="shrink-0 rounded-xl bg-[#EEF3EC] px-3 py-1.5 font-semibold text-[#163828]"
                          >
                            Check soil
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="botanical-card p-6">
              <div className="flex items-center justify-between pb-4">
                <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-[#163828]">
                  <AlertTriangle className="h-4 w-4 text-[#9B4F49]" />
                  Plants Requiring Attention
                </h2>
                <span className="rounded-full bg-[#EFE8DC] px-2.5 py-0.5 text-xs font-semibold text-[#5E4B3B]">
                  {attentionPlants.length + openAlerts.length}
                </span>
              </div>

              {attentionPlants.length === 0 && openAlerts.length === 0 ? (
                <p className="rounded-2xl bg-[#F4EFE4]/60 p-4 text-xs text-[#627B67]">
                  All plants look comfortable right now.
                </p>
              ) : (
                <div className="space-y-3">
                  {attentionPlants.map((p) => (
                    <div
                      key={`att-${p.id}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FAF7F0] p-3.5 text-xs"
                    >
                      <div className="flex items-center gap-3">
                        <PlantImage
                          src={p.photoUrl}
                          alt={p.name}
                          fallbackLabel=""
                          className="h-11 w-11 shrink-0 rounded-xl ring-1 ring-[#E7DEC9]"
                        />
                        <div>
                          <Link
                            to={`/plants/${p.id}`}
                            className="font-semibold text-[#163828] hover:underline"
                          >
                            {p.name}
                          </Link>
                          <p className="mt-0.5 text-[#9B4F49]">
                            Reported: {p.plantConditionLabel}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openConditionModal(p)}
                        className="rounded-xl bg-[#F4EFE4] px-3 py-1.5 font-semibold text-[#3E3024]"
                      >
                        Update condition
                      </button>
                    </div>
                  ))}

                  {openAlerts.map((alert) => (
                    <div
                      key={`al-${alert.id}`}
                      className="flex items-start justify-between gap-3 rounded-2xl bg-[#FDF5F4]/60 p-3.5 text-xs"
                    >
                      <div>
                        <Link
                          to={`/plants/${alert.plant_id}`}
                          className="font-semibold text-[#163828] hover:underline"
                        >
                          {alert.plant_name || `Plant #${alert.plant_id}`}
                        </Link>
                        <p className="mt-0.5 text-[#526056]">{alert.message}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => resolveAlertItem(alert.id)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#EEF3EC] px-3 py-1.5 font-semibold text-[#275837]"
                      >
                        <Check className="h-3 w-3" />
                        Done
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {/* Quick Soil Check / Condition Modal */}
      {quickTask && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#081911]/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => !saving && setQuickTask(null)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[#FFFDF9] p-6 shadow-2xl ring-1 ring-[#E2DACB]"
          >
            <div className="mb-4 flex items-center justify-between border-b border-[#EAE2D3] pb-3">
              <h2 className="font-display text-lg font-semibold text-[#163828]">
                {quickTask.mode === 'soil'
                  ? `Check soil for ${quickTask.plant.name}`
                  : `Update condition for ${quickTask.plant.name}`}
              </h2>
              <button
                type="button"
                onClick={() => !saving && setQuickTask(null)}
                aria-label="Close dialog"
                className="rounded-xl p-1 text-[#78857B] hover:bg-[#F3EDE1]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveQuickTask} className="space-y-4">
              {quickTask.mode === 'soil' ? (
                <div className="grid grid-cols-2 gap-2">
                  {Object.entries(SOIL_CONDITION_LABELS).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setSoilChoice(k)}
                      className={`rounded-2xl px-3 py-3 text-left text-xs font-semibold transition ${
                        soilChoice === k
                          ? 'bg-[#163828] text-white'
                          : 'bg-[#F4EFE4] text-[#3E3024]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#526056]">
                    Current condition
                  </label>
                  <select
                    value={conditionChoice}
                    onChange={(e) => setConditionChoice(e.target.value)}
                    className="botanical-input"
                  >
                    {Object.entries(PLANT_CONDITION_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-[#526056]">
                  Optional note
                </label>
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="botanical-input"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setQuickTask(null)}
                  className="rounded-2xl bg-[#F3EDE1] px-4 py-2 text-xs font-semibold text-[#3E3024]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-[#163828] px-5 py-2 text-xs font-semibold text-white"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </div>
  );
}
