import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import toast from 'react-hot-toast';
import {
  analyzePlantWithAi,
  createCareAction,
  createPlant,
  deletePlant,
  fetchAiHealth,
  fetchAlerts,
  fetchCareActions,
  fetchDashboard,
  fetchPlants,
  fetchSensors,
  getApiErrorMessage,
  resolveAlert,
  runModelBasedAnalysis,
} from '../services/api';

const PlantCareContext = createContext(null);

export const FRIENDLY_STATUS_MAP = {
  Healthy: 'Doing great',
  'Needs Water': 'Thirsty',
  Attention: 'Needs a look',
  Critical: 'Needs care soon',
};

export function getFriendlyStatus(status) {
  return FRIENDLY_STATUS_MAP[status] || status || 'Doing great';
}

function formatRelativeTime(isoString) {
  if (!isoString) return 'Not yet logged';
  const ts = Date.parse(isoString);
  if (Number.isNaN(ts)) return 'Recently';
  const diffMs = Date.now() - ts;
  const diffMins = Math.max(0, Math.floor(diffMs / 60000));
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} min${diffMins === 1 ? '' : 's'} ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours} hr${diffHours === 1 ? '' : 's'} ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} day${diffDays === 1 ? '' : 's'} ago`;
}

function computeNextWatering(lastWateredIso, wateringFrequencyDays = 5, status = 'Healthy') {
  if (status === 'Needs Water') return 'Today';
  if (!lastWateredIso) return `Every ${wateringFrequencyDays} days`;
  const lastTs = Date.parse(lastWateredIso);
  if (Number.isNaN(lastTs)) return `Every ${wateringFrequencyDays} days`;
  const nextTs = lastTs + wateringFrequencyDays * 86400000;
  const diffDays = Math.ceil((nextTs - Date.now()) / 86400000);
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  return `In ${diffDays} days`;
}

function normalizePlant(raw) {
  const tMin = Number(raw.target_moisture_min ?? 40);
  const tMax = Number(raw.target_moisture_max ?? 70);
  const moisture = Number(raw.moisture ?? 0);
  const lightHours = Number(raw.light_hours ?? 5);
  const freq = Number(raw.watering_frequency ?? 5);

  let notes = `Soil is ${moisture}% damp — right in its happy range (${tMin}–${tMax}%).`;
  if (raw.status === 'Needs Water') {
    notes = `Soil is getting dry (${moisture}%). A good drink will help it perk up!`;
  } else if (raw.status === 'Attention') {
    notes = `Soil wetness (${moisture}%) is outside its favorite range (${tMin}–${tMax}%). Worth a quick check.`;
  }

  return {
    id: raw.id,
    name: raw.name,
    scientificName: raw.scientific_name || raw.plant_type || 'Houseplant',
    plantType: raw.plant_type || 'Houseplant',
    location: raw.location,
    status: raw.status || 'Healthy',
    friendlyStatus: getFriendlyStatus(raw.status || 'Healthy'),
    healthScore: Number(raw.health_score ?? 90),
    moisture,
    optimalMoisture: [tMin, tMax],
    targetMoistureMin: tMin,
    targetMoistureMax: tMax,
    temperature: Number(raw.temperature ?? 22),
    lightHours,
    lightLevel:
      lightHours >= 6
        ? 'Bright, indirect light'
        : lightHours >= 4
          ? 'Medium light'
          : 'Gentle shade',
    wateringIntervalDays: freq,
    lastWateredIso: raw.last_watered,
    lastWatered: formatRelativeTime(raw.last_watered),
    nextWatering: computeNextWatering(raw.last_watered, freq, raw.status),
    potSize: raw.plant_type || 'Home Plant',
    soilType: `Happy range ${tMin}–${tMax}%`,
    notes,
  };
}

function buildRecommendations(plants, alerts) {
  const openAlerts = alerts.filter((a) => !a.is_resolved);
  const recs = [];

  for (const alert of openAlerts) {
    const matchingPlant = plants.find((p) => p.id === alert.plant_id);
    recs.push({
      id: `alert-${alert.id}`,
      alertId: alert.id,
      plantId: alert.plant_id,
      plantName: alert.plant_name || matchingPlant?.name || `Plant #${alert.plant_id}`,
      priority:
        alert.severity === 'high' || alert.severity === 'critical'
          ? 'Soon'
          : 'Keep an eye on',
      badgeLabel: alert.alert_type === 'low_moisture' ? 'Thirsty' : 'Care tip',
      title:
        alert.alert_type === 'low_moisture'
          ? 'Time for a drink of water'
          : 'Check how this plant is feeling',
      reason: alert.message,
      actionLabel: alert.alert_type === 'low_moisture' ? 'Give Water' : 'Mark Done',
      actionType: alert.alert_type === 'low_moisture' ? 'water' : 'resolve',
    });
  }

  for (const plant of plants) {
    const alreadyCovered = recs.some((r) => r.plantId === plant.id);
    if (!alreadyCovered && plant.status !== 'Healthy') {
      recs.push({
        id: `plant-${plant.id}`,
        alertId: null,
        plantId: plant.id,
        plantName: plant.name,
        priority: plant.status === 'Needs Water' ? 'Soon' : 'Keep an eye on',
        badgeLabel: plant.friendlyStatus,
        title:
          plant.status === 'Needs Water'
            ? `Water ${plant.name} so the soil reaches ${plant.targetMoistureMin}–${plant.targetMoistureMax}%`
            : `Take a quick look at ${plant.name} (${plant.moisture}% damp)`,
        reason: plant.notes,
        actionLabel: 'Give Water',
        actionType: 'water',
      });
    }
  }

  return recs;
}

function buildActivities(careActions, alerts) {
  const actionItems = careActions.map((act) => ({
    id: `care-${act.id}`,
    type: act.action_type === 'water' ? 'water' : 'ai',
    title:
      act.action_type === 'water'
        ? `Watered ${act.plant_name || `Plant #${act.plant_id}`}`
        : `${act.plant_name || `Plant #${act.plant_id}`} — ${act.action_type}`,
    detail:
      act.moisture_before != null && act.moisture_after != null
        ? `Soil went from ${act.moisture_before}% to ${act.moisture_after}% damp.`
        : act.description,
    time: formatRelativeTime(act.created_at),
    createdAt: act.created_at,
  }));

  const alertItems = alerts
    .filter((a) => !a.is_resolved)
    .map((a) => ({
      id: `al-${a.id}`,
      type: 'alert',
      title: `${a.plant_name || `Plant #${a.plant_id}`} needs attention`,
      detail: a.message,
      time: formatRelativeTime(a.created_at),
      createdAt: a.created_at,
    }));

  return [...alertItems, ...actionItems].sort((a, b) => {
    const ta = Date.parse(a.createdAt || '') || 0;
    const tb = Date.parse(b.createdAt || '') || 0;
    return tb - ta;
  });
}

export function PlantCareProvider({ children }) {
  const [plants, setPlants] = useState([]);
  const [dashboardData, setDashboardData] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [careActions, setCareActions] = useState([]);
  const [sensorHistoryMap, setSensorHistoryMap] = useState({});
  const [sensorLoadingId, setSensorLoadingId] = useState(null);
  const [aiHealth, setAiHealth] = useState(null);

  const [featuredPlantId, setFeaturedPlantId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busyPlantIds, setBusyPlantIds] = useState({});

  const loadSensorsForPlant = useCallback(async (plantId) => {
    if (!plantId) return [];
    setSensorLoadingId(plantId);
    try {
      const res = await fetchSensors(plantId, 60);
      const readings = res.readings || [];
      setSensorHistoryMap((prev) => ({ ...prev, [plantId]: readings }));
      return readings;
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't load soil history right now."));
      return [];
    } finally {
      setSensorLoadingId((curr) => (curr === plantId ? null : curr));
    }
  }, []);

  const refreshAll = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [dashRes, plantsRes, alertsRes, actionsRes, aiHealthRes] =
        await Promise.all([
          fetchDashboard(),
          fetchPlants(),
          fetchAlerts(),
          fetchCareActions({ limit: 40 }),
          fetchAiHealth().catch(() => null),
        ]);

      const normalizedPlants = (plantsRes.plants || []).map(normalizePlant);
      setDashboardData(dashRes);
      setPlants(normalizedPlants);
      setAlerts(alertsRes.alerts || []);
      setCareActions(actionsRes.care_actions || []);
      if (aiHealthRes) setAiHealth(aiHealthRes);

      setFeaturedPlantId((prevId) => {
        if (prevId && normalizedPlants.some((p) => p.id === prevId)) {
          return prevId;
        }
        return normalizedPlants[0]?.id ?? null;
      });
    } catch (err) {
      const msg = getApiErrorMessage(
        err,
        "We couldn't connect to your garden right now."
      );
      setError(msg);
      if (!silent) toast.error(msg);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (featuredPlantId) {
      loadSensorsForPlant(featuredPlantId);
    }
  }, [featuredPlantId, loadSensorsForPlant]);

  const waterPlant = async (plantId, amountMl = 320) => {
    const target = plants.find((p) => p.id === plantId);
    if (!target) return null;

    setBusyPlantIds((prev) => ({ ...prev, [plantId]: true }));
    try {
      const targetMoisture = Math.min(
        target.targetMoistureMax - 2,
        Math.max(target.moisture + 22, target.targetMoistureMin + 10)
      );
      const roundedAfter =
        Math.round(Math.min(100, Math.max(0, targetMoisture)) * 100) / 100;

      await createCareAction({
        plant_id: plantId,
        action_type: 'water',
        description: `Gave ${target.name} a drink (${amountMl} ml)`,
        moisture_before: target.moisture,
        moisture_after: roundedAfter,
      });

      await refreshAll({ silent: true });
      await loadSensorsForPlant(plantId);
      toast.success(`Gave ${target.name} water — soil is now ${roundedAfter}% damp`);
      return roundedAfter;
    } catch (err) {
      toast.error(getApiErrorMessage(err, `Couldn't water ${target.name}.`));
      return null;
    } finally {
      setBusyPlantIds((prev) => ({ ...prev, [plantId]: false }));
    }
  };

  const resolveAlertItem = async (alertId) => {
    try {
      await resolveAlert(alertId);
      await refreshAll({ silent: true });
      toast.success('Marked as handled');
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't update that reminder."));
    }
  };

  const applyRecommendation = async (recId) => {
    const recs = buildRecommendations(plants, alerts);
    const rec = recs.find((r) => r.id === recId);
    if (!rec) return;

    if (rec.actionType === 'water') {
      await waterPlant(rec.plantId, 350);
      return;
    }
    if (rec.alertId) {
      await resolveAlertItem(rec.alertId);
    }
  };

  const dismissRecommendation = async (recId) => {
    const recs = buildRecommendations(plants, alerts);
    const rec = recs.find((r) => r.id === recId);
    if (rec?.alertId) {
      await resolveAlertItem(rec.alertId);
    } else {
      toast('Tip noted!', { icon: '🌿' });
    }
  };

  const addPlant = async (newPlant) => {
    try {
      const created = await createPlant({
        name: newPlant.name,
        scientific_name: newPlant.scientificName || undefined,
        plant_type: newPlant.plantType || 'Houseplant',
        location: newPlant.location || 'Living Room',
        moisture: Number(newPlant.moisture),
        target_moisture_min: Number(newPlant.targetMoistureMin ?? 40),
        target_moisture_max: Number(newPlant.targetMoistureMax ?? 70),
        temperature: Number(newPlant.temperature ?? 22.5),
        light_hours: Number(newPlant.lightHours ?? 5.5),
        watering_frequency: Number(newPlant.wateringFrequency ?? 5),
      });
      await refreshAll({ silent: true });
      toast.success(`Added ${created.plant.name} to your garden`);
      return normalizePlant(created.plant);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't add your plant right now."));
      throw err;
    }
  };

  const removePlant = async (plantId) => {
    const target = plants.find((p) => p.id === plantId);
    try {
      await deletePlant(plantId);
      await refreshAll({ silent: true });
      toast.success(`Removed ${target?.name || 'plant'} from your garden`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't remove that plant."));
    }
  };

  const runAiDiagnostic = async () => {
    const target = plants.find((p) => p.id === featuredPlantId) || plants[0];
    if (!target) {
      toast('Add a plant first so we can check how it is doing.');
      return null;
    }

    const toastId = toast.loading(`Checking ${target.name}...`);
    try {
      const [agentRes, aiRes] = await Promise.all([
        runModelBasedAnalysis(target.id, {}),
        analyzePlantWithAi(target.id, {}),
      ]);
      await refreshAll({ silent: true });
      const actionText =
        agentRes.decision.action === 'water'
          ? 'could use some water soon'
          : agentRes.decision.action === 'hold'
            ? 'has plenty of water already'
            : 'looks happy today';
      toast.success(`${target.name} ${actionText}`, { id: toastId });
      return { agentRes, aiRes };
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't check your plant right now."), {
        id: toastId,
      });
      return null;
    }
  };

  const recommendations = useMemo(
    () => buildRecommendations(plants, alerts),
    [plants, alerts]
  );

  const activities = useMemo(
    () => buildActivities(careActions, alerts),
    [careActions, alerts]
  );

  const stats = useMemo(() => {
    if (dashboardData) {
      return {
        total: dashboardData.total_plants ?? plants.length,
        healthy: dashboardData.healthy_plants ?? 0,
        needingWater: dashboardData.plants_needing_water ?? 0,
        needingAttention: dashboardData.plants_needing_attention ?? 0,
        avgMoisture: Math.round(dashboardData.average_moisture ?? 0),
        alerts: dashboardData.active_alerts_count ?? 0,
      };
    }
    const total = plants.length;
    const healthy = plants.filter((p) => p.status === 'Healthy').length;
    const avgMoisture = total
      ? Math.round(plants.reduce((sum, p) => sum + p.moisture, 0) / total)
      : 0;
    const activeAlerts = alerts.filter((a) => !a.is_resolved).length;
    return {
      total,
      healthy,
      needingWater: 0,
      needingAttention: 0,
      avgMoisture,
      alerts: activeAlerts,
    };
  }, [dashboardData, plants, alerts]);

  const featuredPlant = useMemo(
    () => plants.find((p) => p.id === featuredPlantId) || plants[0] || null,
    [plants, featuredPlantId]
  );

  return (
    <PlantCareContext.Provider
      value={{
        plants,
        alerts,
        careActions,
        recommendations,
        activities,
        stats,
        featuredPlant,
        featuredPlantId,
        setFeaturedPlantId,
        sensorHistoryMap,
        sensorLoadingId,
        loadSensorsForPlant,
        aiHealth,
        searchQuery,
        setSearchQuery,
        loading,
        error,
        busyPlantIds,
        refreshAll,
        waterPlant,
        resolveAlertItem,
        applyRecommendation,
        dismissRecommendation,
        addPlant,
        removePlant,
        runAiDiagnostic,
      }}
    >
      {children}
    </PlantCareContext.Provider>
  );
}

export function usePlantCare() {
  const ctx = useContext(PlantCareContext);
  if (!ctx) {
    throw new Error('usePlantCare must be used within a PlantCareProvider');
  }
  return ctx;
}
