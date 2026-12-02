import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  CalendarClock,
  Camera,
  ChevronDown,
  ClipboardCheck,
  Clock,
  Droplets,
  Edit3,
  HeartPulse,
  Loader2,
  MapPin,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import PlantImage from '../components/PlantImage';
import {
  PLANT_CONDITION_LABELS,
  SOIL_CONDITION_LABELS,
  SUNLIGHT_LABELS,
  usePlantCare,
} from '../hooks/usePlantCare';
import {
  analyzePlantWithAi,
  checkInGardenPlant,
  deletePlantPhoto,
  fetchPlantMonitoring,
  getApiErrorMessage,
  resolveMediaUrl,
  uploadPlantPhoto,
} from '../services/api';

function toLocalDateTimeInputValue(date = new Date()) {
  const tzOffsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - tzOffsetMs).toISOString().slice(0, 16);
}

function formatDateTimeLabel(isoString) {
  if (!isoString) return 'Recently';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return 'Recently';
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatShortDate(isoString) {
  if (!isoString) return 'Soon';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return 'Soon';
  return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function buildNextCareAction(plant, monitoring) {
  if (!plant) {
    return {
      title: 'Check the top layer of soil.',
      subtitle: 'Feel 2–3 cm below the surface before deciding whether to water.',
      tone: 'sage',
    };
  }
  if (['drooping', 'yellowing_leaves', 'brown_tips', 'pest_signs'].includes(plant.plantCondition)) {
    return {
      title: 'Your plant may need attention.',
      subtitle: `Condition is marked "${plant.plantConditionLabel}". Check the leaves, drainage, and top layer of soil.`,
      tone: 'blush',
    };
  }
  if (
    monitoring?.check_status === 'check_overdue' ||
    monitoring?.check_status === 'check_now' ||
    plant.soilCondition === 'dry' ||
    plant.soilCondition === 'not_checked'
  ) {
    return {
      title: 'Check the top layer of soil.',
      subtitle:
        monitoring?.reminder_message ||
        'Feel the soil before watering rather than relying only on the calendar.',
      tone: 'earth',
    };
  }
  if (monitoring?.check_status === 'due_soon') {
    return {
      title: 'Plan a quick soil check soon.',
      subtitle: monitoring.reminder_message,
      tone: 'sage',
    };
  }
  return {
    title: 'No action needed right now.',
    subtitle: 'Your plant looks steady. Wait until the soil feels ready before watering again.',
    tone: 'sage',
  };
}

function buildConciseRecommendations(plant, monitoring) {
  if (!plant) return [];
  const tips = [];

  const soilCond = plant.soilCondition || 'not_checked';
  const lastWateredText = monitoring?.elapsed_watering_label;

  if (soilCond === 'not_checked') {
    if (plant.lastWateredIso && lastWateredText && lastWateredText !== 'Not recorded yet') {
      tips.push({
        label: 'Estimate',
        text: `Check the soil before watering. Your last watering was recorded ${lastWateredText}, and the soil condition has not been checked since.`,
      });
    } else {
      tips.push({
        label: 'Your update',
        text: 'Check the top 2–3 cm of soil with your finger and log whether it feels wet, slightly moist, or dry.',
      });
    }
  } else if (soilCond === 'dry') {
    tips.push({
      label: 'Your update',
      text: 'The soil was last marked dry. Confirm the top layer still feels dry, then water thoroughly and let excess drain.',
    });
  } else if (soilCond === 'wet') {
    tips.push({
      label: 'Your update',
      text: 'Soil is currently marked wet — pause watering until the upper layer dries down.',
    });
  } else {
    tips.push({
      label: 'Estimate',
      text: `Soil feels slightly moist. Next check is suggested around ${formatShortDate(monitoring?.next_check_at)} before deciding whether to water.`,
    });
  }

  if (plant.plantCondition === 'yellowing_leaves') {
    tips.push({
      label: 'Plant guide',
      text: 'Yellowing leaves often follow soggy roots or low light. Check drainage holes before adding more water.',
    });
  } else if (plant.plantCondition === 'drooping') {
    tips.push({
      label: 'Plant guide',
      text: 'Drooping can come from either very dry or overly wet soil — always feel the soil first.',
    });
  } else if (plant.plantCondition === 'brown_tips') {
    tips.push({
      label: 'Plant guide',
      text: 'Brown leaf tips commonly happen in dry indoor air or near heating vents.',
    });
  } else if (plant.plantCondition === 'pest_signs') {
    tips.push({
      label: 'Plant guide',
      text: 'Inspect leaf undersides and new shoots gently, and keep nearby plants spaced slightly apart.',
    });
  } else {
    tips.push({
      label: 'Plant guide',
      text: 'Water evenly at the base when needed and avoid letting the pot sit in standing saucer water.',
    });
  }

  return tips.slice(0, 3);
}

export default function PlantDetails() {
  const { plantId } = useParams();
  const navigate = useNavigate();
  const {
    plants,
    featuredPlant,
    loading,
    busyPlantIds,
    refreshAll,
    waterPlant,
    editPlant,
  } = usePlantCare();

  const [monitoringData, setMonitoringData] = useState(null);
  const [monitoringLoading, setMonitoringLoading] = useState(false);

  const [aiInsights, setAiInsights] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [infoExpanded, setInfoExpanded] = useState(false);

  // Action Modals
  const [activeModal, setActiveModal] = useState(null); // 'water' | 'soil' | 'condition' | 'photo' | 'edit' | null
  const [savingAction, setSavingAction] = useState(false);

  const [waterForm, setWaterForm] = useState({
    wateredAt: toLocalDateTimeInputValue(),
    amountMl: '',
    soilConditionBefore: 'dry',
    note: '',
  });
  const [soilForm, setSoilForm] = useState({
    soilCondition: 'slightly_moist',
    note: '',
  });
  const [conditionForm, setConditionForm] = useState({
    plantCondition: 'healthy',
    sunlightExposure: 'bright_indirect',
    note: '',
  });
  const [photoFile, setPhotoFile] = useState(null);
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoCondition, setPhotoCondition] = useState('healthy');
  const [deletingPhotoId, setDeletingPhotoId] = useState(null);

  const [editForm, setEditForm] = useState({
    name: '',
    scientificName: '',
    plantType: 'Houseplant',
    environment: 'indoor',
    location: '',
    potOrArea: '',
    soilType: '',
    soilCondition: 'not_checked',
    sunlightExposure: 'bright_indirect',
    temperature: '',
    plantCondition: 'healthy',
    wateringFrequency: 5,
    careNotes: '',
  });

  const parsedId = plantId ? Number(plantId) : null;
  const activePlant =
    (parsedId ? plants.find((p) => p.id === parsedId) : null) ||
    (!plantId ? featuredPlant || plants[0] : null);

  const loadMonitoring = useCallback(async (id) => {
    if (!id) return;
    setMonitoringLoading(true);
    try {
      const res = await fetchPlantMonitoring(id);
      setMonitoringData(res);
    } catch {
      setMonitoringData(null);
    } finally {
      setMonitoringLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!activePlant?.id) return;
    setAiInsights(null);
    setSoilForm({
      soilCondition: activePlant.soilCondition || 'slightly_moist',
      note: '',
    });
    setConditionForm({
      plantCondition: activePlant.plantCondition || 'healthy',
      sunlightExposure: activePlant.sunlightExposure || 'bright_indirect',
      note: '',
    });
    setPhotoCondition(activePlant.plantCondition || 'healthy');
    setWaterForm({
      wateredAt: toLocalDateTimeInputValue(),
      amountMl: '',
      soilConditionBefore: activePlant.soilCondition || 'dry',
      note: '',
    });
    loadMonitoring(activePlant.id);
  }, [activePlant?.id, loadMonitoring]);

  const openEditModal = () => {
    if (!activePlant) return;
    setEditForm({
      name: activePlant.name || '',
      scientificName: activePlant.scientificName || '',
      plantType: activePlant.plantType || 'Houseplant',
      environment: activePlant.environment || 'indoor',
      location: activePlant.location || '',
      potOrArea: activePlant.potOrArea || '',
      soilType: activePlant.soilType || '',
      soilCondition: activePlant.soilCondition || 'not_checked',
      sunlightExposure: activePlant.sunlightExposure || 'bright_indirect',
      temperature: activePlant.temperatureKnown ? String(activePlant.temperature) : '',
      plantCondition: activePlant.plantCondition || 'healthy',
      wateringFrequency: activePlant.wateringIntervalDays || 5,
      careNotes: activePlant.careNotes || '',
    });
    setActiveModal('edit');
  };

  const handleWaterSubmit = async (e) => {
    e.preventDefault();
    if (!activePlant) return;
    const wateredIso = waterForm.wateredAt
      ? new Date(waterForm.wateredAt).toISOString()
      : undefined;
    const updated = await waterPlant(activePlant.id, {
      wateredAt: wateredIso,
      amountMl: waterForm.amountMl ? Number(waterForm.amountMl) : undefined,
      soilConditionBefore: waterForm.soilConditionBefore,
      note: waterForm.note,
    });
    if (updated !== null) {
      setActiveModal(null);
      await loadMonitoring(activePlant.id);
    }
  };

  const handleSoilSubmit = async (e) => {
    e.preventDefault();
    if (!activePlant || savingAction) return;
    setSavingAction(true);
    try {
      await checkInGardenPlant(activePlant.id, {
        activity_type: 'soil_check',
        soil_condition: soilForm.soilCondition,
        ...(soilForm.note.trim() ? { note: soilForm.note.trim() } : {}),
      });
      toast.success(`Soil check recorded for ${activePlant.name}`);
      setActiveModal(null);
      await Promise.all([refreshAll({ silent: true }), loadMonitoring(activePlant.id)]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't save that soil check."));
    } finally {
      setSavingAction(false);
    }
  };

  const handleConditionSubmit = async (e) => {
    e.preventDefault();
    if (!activePlant || savingAction) return;
    setSavingAction(true);
    try {
      await checkInGardenPlant(activePlant.id, {
        activity_type: 'condition_update',
        plant_condition: conditionForm.plantCondition,
        sunlight_exposure: conditionForm.sunlightExposure,
        ...(conditionForm.note.trim() ? { note: conditionForm.note.trim() } : {}),
      });
      toast.success(`Updated condition for ${activePlant.name}`);
      setActiveModal(null);
      await Promise.all([refreshAll({ silent: true }), loadMonitoring(activePlant.id)]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't update plant condition."));
    } finally {
      setSavingAction(false);
    }
  };

  const handlePhotoUpload = async (e) => {
    e.preventDefault();
    if (!activePlant || !photoFile || savingAction) return;
    setSavingAction(true);
    try {
      const fd = new FormData();
      fd.append('file', photoFile);
      if (photoCaption.trim()) fd.append('caption', photoCaption.trim());
      if (photoCondition) fd.append('plant_condition', photoCondition);
      await uploadPlantPhoto(activePlant.id, fd);
      toast.success('Photo saved to your visual timeline!');
      setPhotoFile(null);
      setPhotoCaption('');
      setActiveModal(null);
      await Promise.all([refreshAll({ silent: true }), loadMonitoring(activePlant.id)]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't upload that photo."));
    } finally {
      setSavingAction(false);
    }
  };

  const handleDeletePhoto = async (photoId) => {
    if (!activePlant || deletingPhotoId) return;
    setDeletingPhotoId(photoId);
    try {
      await deletePlantPhoto(activePlant.id, photoId);
      toast.success('Photo removed');
      await Promise.all([refreshAll({ silent: true }), loadMonitoring(activePlant.id)]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't delete that photo."));
    } finally {
      setDeletingPhotoId(null);
    }
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!activePlant || savingAction) return;
    setSavingAction(true);
    try {
      await editPlant(activePlant.id, editForm);
      setActiveModal(null);
      await loadMonitoring(activePlant.id);
    } catch {
      // toast handled in editPlant
    } finally {
      setSavingAction(false);
    }
  };

  const handleQuickGuide = async () => {
    if (!activePlant || aiLoading) return;
    setAiLoading(true);
    try {
      const res = await analyzePlantWithAi(activePlant.id, {});
      setAiInsights(res);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't load extra plant guidance right now."));
    } finally {
      setAiLoading(false);
    }
  };

  const monitoring = monitoringData?.monitoring;
  const photos = monitoringData?.photos || [];
  const activities = monitoringData?.activities || [];

  const nextAction = useMemo(
    () => buildNextCareAction(activePlant, monitoring),
    [activePlant, monitoring]
  );
  const conciseTips = useMemo(
    () => buildConciseRecommendations(activePlant, monitoring),
    [activePlant, monitoring]
  );

  if (loading && plants.length === 0) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-[#627B67]">
        <Loader2 className="h-5 w-5 animate-spin text-[#275837]" />
        Opening your plant...
      </div>
    );
  }

  if (!activePlant) {
    return (
      <div className="botanical-card p-10 text-center">
        <h1 className="font-display text-xl font-semibold text-[#163828]">
          Plant not found in My Garden
        </h1>
        <p className="mt-1 text-xs text-[#627B67]">
          It may have been removed, or you may want to browse Explore Plants instead.
        </p>
        <Link
          to="/plants"
          className="mt-4 inline-flex items-center gap-1.5 rounded-2xl bg-[#163828] px-4 py-2 text-xs font-semibold text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to My Garden
        </Link>
      </div>
    );
  }

  const nextCheckShort =
    monitoring?.check_status === 'check_overdue'
      ? 'Check overdue'
      : monitoring?.check_status === 'check_now'
        ? 'Check today'
        : monitoring?.next_check_at
          ? formatShortDate(monitoring.next_check_at)
          : `Every ${activePlant.wateringIntervalDays} days`;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Top Back Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/plants"
          className="inline-flex items-center gap-2 rounded-2xl bg-[#FFFDF9] px-4 py-2 text-xs font-semibold text-[#163828] shadow-soft ring-1 ring-[#E2DACB] transition hover:bg-[#F3EDE1]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to My Garden
        </Link>

        {plants.length > 1 && (
          <select
            aria-label="Switch plant in My Garden"
            value={activePlant.id}
            onChange={(e) => navigate(`/plants/${e.target.value}`)}
            className="rounded-2xl border border-[#DFD6C5] bg-[#FFFDF9] px-3.5 py-2 text-xs font-semibold text-[#1C2A22] focus:border-[#397049] focus:outline-none"
          >
            {plants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* 1. Plant Header */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="botanical-card overflow-hidden p-5 sm:p-6"
      >
        <div className="grid items-center gap-6 md:grid-cols-12">
          <div className="md:col-span-5">
            <PlantImage
              src={activePlant.photoUrl}
              alt={activePlant.name}
              lazy={false}
              fallbackLabel="No photo yet — add one below"
              className="aspect-[4/3] w-full rounded-2xl ring-1 ring-[#E7DEC9]"
            />
          </div>

          <div className="flex flex-col justify-between gap-4 md:col-span-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#EEF3EC] px-3 py-1 text-xs font-semibold capitalize text-[#275837]">
                    {activePlant.environment}
                  </span>
                  <span className="rounded-full bg-[#FDF5F4] px-3 py-1 text-xs font-semibold text-[#9B4F49]">
                    {activePlant.plantConditionLabel}
                  </span>
                </div>
                <h1 className="mt-3 font-display text-3xl font-semibold text-[#163828]">
                  {activePlant.name}
                </h1>
                <p className="text-sm italic text-[#627B67]">
                  {activePlant.scientificName}
                </p>
              </div>

              <button
                type="button"
                onClick={openEditModal}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-[#F4EFE4] px-3.5 py-2 text-xs font-semibold text-[#163828] transition hover:bg-[#E7DEC9]"
              >
                <Edit3 className="h-3.5 w-3.5 text-[#397049]" />
                Edit details
              </button>
            </div>

            {/* 2. Overview — 5 compact facts only */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <div className="rounded-2xl bg-[#F4EFE4]/65 p-3">
                <p className="flex items-center gap-1 text-[11px] text-[#627B67]">
                  <Droplets className="h-3.5 w-3.5 text-[#275837]" />
                  Soil condition
                </p>
                <p className="mt-1 text-xs font-semibold text-[#1C2A22]">
                  {monitoring?.reported_soil_label || activePlant.soilConditionLabel}
                </p>
              </div>

              <div className="rounded-2xl bg-[#F4EFE4]/65 p-3">
                <p className="flex items-center gap-1 text-[11px] text-[#627B67]">
                  <Clock className="h-3.5 w-3.5 text-[#275837]" />
                  Last watering
                </p>
                <p className="mt-1 text-xs font-semibold text-[#1C2A22]">
                  {monitoring?.elapsed_watering_label || activePlant.lastWatered}
                </p>
              </div>

              <div className="rounded-2xl bg-[#F4EFE4]/65 p-3">
                <p className="flex items-center gap-1 text-[11px] text-[#627B67]">
                  <CalendarClock className="h-3.5 w-3.5 text-[#785F47]" />
                  Next soil check
                </p>
                <p className="mt-1 text-xs font-semibold text-[#1C2A22]">
                  {nextCheckShort}
                </p>
              </div>

              <div className="rounded-2xl bg-[#F4EFE4]/65 p-3">
                <p className="flex items-center gap-1 text-[11px] text-[#627B67]">
                  <HeartPulse className="h-3.5 w-3.5 text-[#9B4F49]" />
                  Plant condition
                </p>
                <p className="mt-1 text-xs font-semibold text-[#1C2A22]">
                  {activePlant.plantConditionLabel}
                </p>
              </div>

              <div className="col-span-2 rounded-2xl bg-[#F4EFE4]/65 p-3 sm:col-span-2">
                <p className="flex items-center gap-1 text-[11px] text-[#627B67]">
                  <Sun className="h-3.5 w-3.5 text-[#C5756E]" />
                  Sunlight
                </p>
                <p className="mt-1 text-xs font-semibold text-[#1C2A22]">
                  {activePlant.sunlightLabel}
                </p>
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      {/* 3. Next Care Action (Prominent) + 4. Care Actions */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div
          className={`rounded-3xl p-6 shadow-card lg:col-span-7 ${
            nextAction.tone === 'blush'
              ? 'bg-[#FDF5F4] text-[#4E2825] ring-1 ring-[#F2CFCB]'
              : nextAction.tone === 'earth'
                ? 'bg-[#EFE8DC] text-[#3E3024] ring-1 ring-[#DFD3BF]'
                : 'bg-[#EEF3EC] text-[#163828] ring-1 ring-[#D8E2D3]'
          }`}
        >
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] opacity-75">
            Next Care Action
          </span>
          <h2 className="mt-2 font-display text-2xl font-semibold">
            {monitoringLoading && !monitoring ? 'Checking your plant logs...' : nextAction.title}
          </h2>
          <p className="mt-2 text-sm leading-relaxed opacity-90">
            {nextAction.subtitle}
          </p>
        </div>

        <div className="botanical-card flex flex-col justify-between p-6 lg:col-span-5">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#627B67]">
            Care Actions
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={Boolean(busyPlantIds[activePlant.id])}
              onClick={() => {
                setWaterForm({
                  wateredAt: toLocalDateTimeInputValue(),
                  amountMl: '',
                  soilConditionBefore: activePlant.soilCondition || 'dry',
                  note: '',
                });
                setActiveModal('water');
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#163828] px-3 py-3 text-xs font-semibold text-[#FFFDF9] transition hover:bg-[#224F3A]"
            >
              <Droplets className="h-3.5 w-3.5 text-[#B5D6BC]" />
              Record watering
            </button>

            <button
              type="button"
              onClick={() => setActiveModal('soil')}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#EEF3EC] px-3 py-3 text-xs font-semibold text-[#163828] transition hover:bg-[#DCE7DA]"
            >
              <ClipboardCheck className="h-3.5 w-3.5 text-[#275837]" />
              Check soil
            </button>

            <button
              type="button"
              onClick={() => setActiveModal('condition')}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#F4EFE4] px-3 py-3 text-xs font-semibold text-[#3E3024] transition hover:bg-[#EAE2D3]"
            >
              <HeartPulse className="h-3.5 w-3.5 text-[#9B4F49]" />
              Update condition
            </button>

            <button
              type="button"
              onClick={() => setActiveModal('photo')}
              className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[#FDF5F4] px-3 py-3 text-xs font-semibold text-[#9B4F49] transition hover:bg-[#FAE8E6]"
            >
              <Camera className="h-3.5 w-3.5" />
              Add a photo
            </button>
          </div>
        </div>
      </section>

      {/* Concise Recommendations */}
      <section className="botanical-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#C5756E]" />
            <h2 className="font-display text-lg font-semibold text-[#163828]">
              Care Recommendations
            </h2>
          </div>

          <button
            type="button"
            disabled={aiLoading}
            onClick={handleQuickGuide}
            className="inline-flex items-center gap-1.5 rounded-2xl bg-[#EEF3EC] px-3.5 py-1.5 text-xs font-semibold text-[#163828] transition hover:bg-[#DCE7DA] disabled:opacity-60"
          >
            {aiLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {aiLoading ? 'Thinking...' : 'Ask Plant Helper'}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {conciseTips.map((tip, idx) => (
            <div key={idx} className="rounded-2xl bg-[#FAF7F0] p-4">
              <span className="inline-block rounded-full bg-[#EEF3EC] px-2.5 py-0.5 text-[10px] font-semibold text-[#275837]">
                {tip.label}
              </span>
              <p className="mt-2 text-xs leading-relaxed text-[#1C2A22]">
                {tip.text}
              </p>
            </div>
          ))}
        </div>

        {aiInsights && (
          <div className="mt-4 rounded-2xl bg-[#F4EFE4]/70 p-4 text-xs leading-relaxed text-[#1C2A22]">
            <p className="font-semibold text-[#163828]">Plant Helper Note</p>
            <p className="mt-1">{aiInsights.answer}</p>
          </div>
        )}
      </section>

      {/* Recent Photographs (when present or quick prompt) + 5. Plant Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="botanical-card p-6 lg:col-span-5">
          <div className="flex items-center justify-between pb-3">
            <h2 className="font-display text-lg font-semibold text-[#163828]">
              Photo History
            </h2>
            <button
              type="button"
              onClick={() => setActiveModal('photo')}
              className="rounded-xl bg-[#EEF3EC] px-3 py-1.5 text-xs font-semibold text-[#163828] hover:bg-[#DCE7DA]"
            >
              + Add photo
            </button>
          </div>

          {photos.length === 0 ? (
            <p className="rounded-2xl bg-[#F4EFE4]/55 p-5 text-xs text-[#627B67]">
              No uploaded photos yet. Use <strong>Add a photo</strong> to track leaf growth over time.
            </p>
          ) : (
            <div className="space-y-3">
              <p className="text-[11px] text-[#78857B]">
                Saved for your visual timeline (not analyzed by AI vision).
              </p>
              <div className="grid grid-cols-2 gap-3">
                {photos.map((photo) => (
                  <div
                    key={photo.id}
                    className="overflow-hidden rounded-2xl bg-[#FAF7F0] ring-1 ring-[#EAE2D3]"
                  >
                    <PlantImage
                      src={resolveMediaUrl(photo.url)}
                      alt={photo.caption || activePlant.name}
                      className="aspect-square w-full"
                    />
                    <div className="flex items-center justify-between gap-1 p-2.5 text-[11px]">
                      <span className="truncate font-medium text-[#1C2A22]">
                        {photo.caption || formatShortDate(photo.taken_at)}
                      </span>
                      <button
                        type="button"
                        disabled={deletingPhotoId === photo.id}
                        onClick={() => handleDeletePhoto(photo.id)}
                        aria-label="Delete photo"
                        className="rounded-lg p-1 text-[#78857B] hover:bg-[#FDF5F4] hover:text-[#9B4F49]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="botanical-card p-6 lg:col-span-7">
          <div className="flex items-center justify-between pb-4">
            <h2 className="font-display text-lg font-semibold text-[#163828]">
              Plant Activity
            </h2>
            <span className="rounded-full bg-[#F4EFE4] px-3 py-0.5 text-[11px] font-semibold text-[#5E4B3B]">
              {activities.length} logs
            </span>
          </div>

          {activities.length === 0 ? (
            <p className="rounded-2xl bg-[#F4EFE4]/55 p-5 text-xs text-[#627B67]">
              No care events logged yet. Record a watering, soil check, or photo to begin.
            </p>
          ) : (
            <ul className="max-h-[360px] space-y-2.5 overflow-y-auto pr-1">
              {activities.map((act) => (
                <li
                  key={act.id}
                  className="flex items-start justify-between gap-3 rounded-2xl bg-[#FAF7F0] px-4 py-3 text-xs"
                >
                  <div>
                    <span className="inline-block rounded-full bg-[#EEF3EC] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#275837]">
                      {act.activity_type.replace('_', ' ')}
                    </span>
                    <p className="mt-1.5 font-medium text-[#1C2A22]">
                      {act.summary}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] text-[#78857B]">
                    {formatDateTimeLabel(act.occurred_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* 6. Collapsible Plant Information */}
      <section className="botanical-card overflow-hidden">
        <button
          type="button"
          onClick={() => setInfoExpanded((prev) => !prev)}
          aria-expanded={infoExpanded}
          className="flex w-full items-center justify-between px-6 py-4 text-left transition hover:bg-[#F4EFE4]/40"
        >
          <div>
            <h2 className="font-display text-base font-semibold text-[#163828]">
              Plant Information
            </h2>
            <p className="text-xs text-[#627B67]">
              Spot, pot size, soil type, optional temperature, and saved notes
            </p>
          </div>
          <ChevronDown
            className={`h-4 w-4 text-[#526056] transition-transform ${
              infoExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>

        {infoExpanded && (
          <div className="grid grid-cols-1 gap-3 border-t border-[#EAE2D3] px-6 py-5 text-xs sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-2xl bg-[#FAF7F0] p-3.5">
              <p className="flex items-center gap-1 text-[#627B67]">
                <MapPin className="h-3.5 w-3.5" />
                Location
              </p>
              <p className="mt-1 font-semibold text-[#1C2A22]">
                {activePlant.location}
              </p>
            </div>
            <div className="rounded-2xl bg-[#FAF7F0] p-3.5">
              <p className="text-[#627B67]">Pot / growing area</p>
              <p className="mt-1 font-semibold text-[#1C2A22]">
                {activePlant.potOrArea || 'Not specified'}
              </p>
            </div>
            <div className="rounded-2xl bg-[#FAF7F0] p-3.5">
              <p className="text-[#627B67]">Soil type</p>
              <p className="mt-1 font-semibold text-[#1C2A22]">
                {activePlant.soilType || 'Not specified'}
              </p>
            </div>
            <div className="rounded-2xl bg-[#FAF7F0] p-3.5">
              <p className="text-[#627B67]">Temperature</p>
              <p className="mt-1 font-semibold text-[#1C2A22]">
                {activePlant.temperatureKnown
                  ? `${activePlant.temperature}°C`
                  : 'Not entered'}
              </p>
            </div>
            <div className="rounded-2xl bg-[#FAF7F0] p-3.5">
              <p className="text-[#627B67]">Typical check cycle</p>
              <p className="mt-1 font-semibold text-[#1C2A22]">
                Every {activePlant.wateringIntervalDays} days
              </p>
            </div>
            <div className="rounded-2xl bg-[#FAF7F0] p-3.5">
              <p className="text-[#627B67]">Care notes</p>
              <p className="mt-1 text-[#1C2A22]">
                {activePlant.careNotes || 'No extra notes saved'}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Modals for Care Actions & Edit Details */}
      {activeModal === 'water' && (
        <ModalShell
          title={`Record watering for ${activePlant.name}`}
          onClose={() => setActiveModal(null)}
        >
          <form onSubmit={handleWaterSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#526056]">
                Date &amp; time watered
              </label>
              <input
                type="datetime-local"
                value={waterForm.wateredAt}
                onChange={(e) =>
                  setWaterForm({ ...waterForm, wateredAt: e.target.value })
                }
                className="botanical-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#526056]">
                Water amount (ml, optional)
              </label>
              <input
                type="number"
                min="10"
                max="5000"
                value={waterForm.amountMl}
                onChange={(e) =>
                  setWaterForm({ ...waterForm, amountMl: e.target.value })
                }
                placeholder="Leave blank if not measured"
                className="botanical-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#526056]">
                Soil condition before watering
              </label>
              <select
                value={waterForm.soilConditionBefore}
                onChange={(e) =>
                  setWaterForm({
                    ...waterForm,
                    soilConditionBefore: e.target.value,
                  })
                }
                className="botanical-input"
              >
                {Object.entries(SOIL_CONDITION_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#526056]">
                Optional note
              </label>
              <textarea
                rows={2}
                value={waterForm.note}
                onChange={(e) =>
                  setWaterForm({ ...waterForm, note: e.target.value })
                }
                className="botanical-input"
              />
            </div>
            <ModalFooter
              busy={Boolean(busyPlantIds[activePlant.id])}
              submitLabel="Save watering"
              onCancel={() => setActiveModal(null)}
            />
          </form>
        </ModalShell>
      )}

      {activeModal === 'soil' && (
        <ModalShell
          title={`Check soil for ${activePlant.name}`}
          onClose={() => !savingAction && setActiveModal(null)}
        >
          <form onSubmit={handleSoilSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(SOIL_CONDITION_LABELS).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSoilForm({ ...soilForm, soilCondition: key })}
                  className={`rounded-2xl px-3 py-3 text-left text-xs font-semibold transition ${
                    soilForm.soilCondition === key
                      ? 'bg-[#163828] text-white'
                      : 'bg-[#F4EFE4] text-[#3E3024] hover:bg-[#EEF3EC]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#526056]">
                Observation note (optional)
              </label>
              <textarea
                rows={2}
                value={soilForm.note}
                onChange={(e) => setSoilForm({ ...soilForm, note: e.target.value })}
                placeholder="e.g., Top 2 cm dry, slightly cool deeper down."
                className="botanical-input"
              />
            </div>
            <ModalFooter
              busy={savingAction}
              submitLabel="Save soil check"
              onCancel={() => setActiveModal(null)}
            />
          </form>
        </ModalShell>
      )}

      {activeModal === 'condition' && (
        <ModalShell
          title={`Update condition for ${activePlant.name}`}
          onClose={() => !savingAction && setActiveModal(null)}
        >
          <form onSubmit={handleConditionSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#526056]">
                Plant condition
              </label>
              <select
                value={conditionForm.plantCondition}
                onChange={(e) =>
                  setConditionForm({
                    ...conditionForm,
                    plantCondition: e.target.value,
                  })
                }
                className="botanical-input"
              >
                {Object.entries(PLANT_CONDITION_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#526056]">
                Sunlight right now
              </label>
              <select
                value={conditionForm.sunlightExposure}
                onChange={(e) =>
                  setConditionForm({
                    ...conditionForm,
                    sunlightExposure: e.target.value,
                  })
                }
                className="botanical-input"
              >
                {Object.entries(SUNLIGHT_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#526056]">
                Observation note (optional)
              </label>
              <textarea
                rows={2}
                value={conditionForm.note}
                onChange={(e) =>
                  setConditionForm({ ...conditionForm, note: e.target.value })
                }
                placeholder="e.g., Unfurling a fresh leaf today."
                className="botanical-input"
              />
            </div>
            <ModalFooter
              busy={savingAction}
              submitLabel="Save update"
              onCancel={() => setActiveModal(null)}
            />
          </form>
        </ModalShell>
      )}

      {activeModal === 'photo' && (
        <ModalShell
          title={`Add a photo for ${activePlant.name}`}
          onClose={() => !savingAction && setActiveModal(null)}
        >
          <form onSubmit={handlePhotoUpload} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#526056]">
                Choose image (JPG, PNG, WEBP, GIF up to 5 MB)
              </label>
              <input
                type="file"
                required
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                className="block w-full text-xs text-[#526056] file:mr-3 file:rounded-xl file:border-0 file:bg-[#163828] file:px-3 py-2 file:text-xs file:font-semibold file:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#526056]">
                Condition shown
              </label>
              <select
                value={photoCondition}
                onChange={(e) => setPhotoCondition(e.target.value)}
                className="botanical-input"
              >
                {Object.entries(PLANT_CONDITION_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#526056]">
                Caption (optional)
              </label>
              <input
                type="text"
                value={photoCaption}
                onChange={(e) => setPhotoCaption(e.target.value)}
                placeholder="e.g., Fresh leaf opening"
                className="botanical-input"
              />
            </div>
            <p className="text-[11px] text-[#78857B]">
              Photos are stored for your personal timeline only and are not inspected by AI vision.
            </p>
            <ModalFooter
              busy={savingAction}
              submitLabel="Upload photo"
              icon={Upload}
              onCancel={() => setActiveModal(null)}
            />
          </form>
        </ModalShell>
      )}

      {activeModal === 'edit' && (
        <ModalShell
          title={`Edit ${activePlant.name}`}
          wide
          onClose={() => !savingAction && setActiveModal(null)}
        >
          <form onSubmit={handleEditSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#526056]">
                  Plant name *
                </label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="botanical-input"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#526056]">
                  Species / scientific name
                </label>
                <input
                  type="text"
                  value={editForm.scientificName}
                  onChange={(e) =>
                    setEditForm({ ...editForm, scientificName: e.target.value })
                  }
                  className="botanical-input"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#526056]">
                  Environment
                </label>
                <select
                  value={editForm.environment}
                  onChange={(e) =>
                    setEditForm({ ...editForm, environment: e.target.value })
                  }
                  className="botanical-input"
                >
                  <option value="indoor">Indoor</option>
                  <option value="balcony">Balcony</option>
                  <option value="rooftop">Rooftop</option>
                  <option value="outdoor">Outdoor</option>
                  <option value="farm">Farm / plot</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#526056]">
                  Spot or room *
                </label>
                <input
                  type="text"
                  required
                  value={editForm.location}
                  onChange={(e) =>
                    setEditForm({ ...editForm, location: e.target.value })
                  }
                  className="botanical-input"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#526056]">
                  Pot or area
                </label>
                <input
                  type="text"
                  value={editForm.potOrArea}
                  onChange={(e) =>
                    setEditForm({ ...editForm, potOrArea: e.target.value })
                  }
                  className="botanical-input"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#526056]">
                  Soil type
                </label>
                <input
                  type="text"
                  value={editForm.soilType}
                  onChange={(e) =>
                    setEditForm({ ...editForm, soilType: e.target.value })
                  }
                  className="botanical-input"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#526056]">
                  Sunlight
                </label>
                <select
                  value={editForm.sunlightExposure}
                  onChange={(e) =>
                    setEditForm({ ...editForm, sunlightExposure: e.target.value })
                  }
                  className="botanical-input"
                >
                  {Object.entries(SUNLIGHT_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#526056]">
                  Temperature (°C, optional)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="-20"
                  max="60"
                  value={editForm.temperature}
                  onChange={(e) =>
                    setEditForm({ ...editForm, temperature: e.target.value })
                  }
                  className="botanical-input"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#526056]">
                  Check soil every (days)
                </label>
                <input
                  type="number"
                  min="1"
                  max="90"
                  value={editForm.wateringFrequency}
                  onChange={(e) =>
                    setEditForm({ ...editForm, wateringFrequency: e.target.value })
                  }
                  className="botanical-input"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#526056]">
                Care notes
              </label>
              <textarea
                rows={2}
                value={editForm.careNotes}
                onChange={(e) =>
                  setEditForm({ ...editForm, careNotes: e.target.value })
                }
                className="botanical-input"
              />
            </div>

            <ModalFooter
              busy={savingAction}
              submitLabel="Save details"
              onCancel={() => setActiveModal(null)}
            />
          </form>
        </ModalShell>
      )}
    </div>
  );
}

function ModalShell({ title, wide = false, onClose, children }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#081911]/55 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        onClick={(e) => e.stopPropagation()}
        className={`max-h-[90vh] w-full overflow-y-auto rounded-3xl bg-[#FFFDF9] p-6 shadow-2xl ring-1 ring-[#E2DACB] ${
          wide ? 'max-w-2xl' : 'max-w-md'
        }`}
      >
        <div className="mb-4 flex items-center justify-between border-b border-[#EAE2D3] pb-3">
          <h2 className="font-display text-lg font-semibold text-[#163828]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-xl p-1 text-[#78857B] hover:bg-[#F3EDE1]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </motion.div>
    </div>
  );
}

function ModalFooter({ busy, submitLabel, onCancel }) {
  return (
    <div className="flex justify-end gap-2 pt-2">
      <button
        type="button"
        disabled={busy}
        onClick={onCancel}
        className="rounded-2xl bg-[#F3EDE1] px-4 py-2.5 text-xs font-semibold text-[#3E3024]"
      >
        Cancel
      </button>
      <button
        type="submit"
        disabled={busy}
        className="inline-flex items-center gap-1.5 rounded-2xl bg-[#163828] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#224F3A] disabled:opacity-60"
      >
        {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        {submitLabel}
      </button>
    </div>
  );
}
