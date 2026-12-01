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

function formatRelativeTime(isoString) {
  if (!isoString) return 'Not recorded';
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
  if (!lastWateredIso) return `Every ${wateringFrequencyDays}d`;
  const lastTs = Date.parse(lastWateredIso);
  if (Number.isNaN(lastTs)) return `Every ${wateringFrequencyDays}d`;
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

  let notes = `Moisture is ${moisture}% (target ${tMin}–${tMax}%).`;
  if (raw.status === 'Needs Water') {
    notes = `Moisture (${moisture}%) is below target minimum (${tMin}%). Watering recommended.`;
  } else if (raw.status === 'Attention') {
    notes = `Moisture (${moisture}%) is outside optimal band (${tMin}–${tMax}%). Check microclimate.`;
  }

  return {
    id: raw.id,
    name: raw.name,
    scientificName: raw.scientific_name || raw.plant_type || 'Botanical specimen',
    plantType: raw.plant_type || 'Tropical',
    location: raw.location,
    status: raw.status || 'Healthy',
    healthScore: Number(raw.health_score ?? 90),
    moisture,
    optimalMoisture: [tMin, tMax],
    targetMoistureMin: tMin,
    targetMoistureMax: tMax,
    temperature: Number(raw.temperature ?? 22),
    lightHours,
    lightLevel: lightHours >= 6 ? 'Bright Indirect' : lightHours >= 4 ? 'Medium Indirect' : 'Low Light',
    wateringIntervalDays: freq,
    lastWateredIso: raw.last_watered,
    lastWatered: formatRelativeTime(raw.last_watered),
    nextWatering: computeNextWatering(raw.last_watered, freq, raw.status),
    potSize: raw.plant_type || 'Indoor Zone',
    soilType: `Target ${tMin}–${tMax}%`,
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
          ? 'Urgent'
          : 'Attention',
      confidence: 95,
      title:
        alert.alert_type === 'low_moisture'
          ? 'Restore root-zone moisture'
          : 'Inspect plant microclimate',
      reason: alert.message,
      actionLabel: alert.alert_type === 'low_moisture' ? 'Water Now' : 'Resolve Alert',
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
        priority: plant.status === 'Needs Water' ? 'Urgent' : 'Attention',
        confidence: 90,
        title:
          plant.status === 'Needs Water'
            ? `Water ${plant.name} toward ${plant.targetMoistureMin}–${plant.targetMoistureMax}%`
            : `Monitor ${plant.name} moisture (${plant.moisture}%)`,
        reason: plant.notes,
        actionLabel: 'Water Now',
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
    title: `${act.plant_name || `Plant #${act.plant_id}`} — ${act.action_type}`,
    detail:
      act.moisture_before != null && act.moisture_after != null
        ? `${act.description} (${act.moisture_before}% → ${act.moisture_after}%)`
        : act.description,
    time: formatRelativeTime(act.created_at),
    createdAt: act.created_at,
  }));

  const alertItems = alerts
    .filter((a) => !a.is_resolved)
    .map((a) => ({
      id: `al-${a.id}`,
      type: 'alert',
      title: `Alert: ${a.plant_name || `Plant #${a.plant_id}`}`,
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
      toast.error(getApiErrorMessage(err, 'Failed to load sensor readings.'));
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
        'Unable to connect to Plant Care backend server.'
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
      const roundedAfter = Math.round(Math.min(100, Math.max(0, targetMoisture)) * 100) / 100;

      await createCareAction({
        plant_id: plantId,
        action_type: 'water',
        description: `Watered ${target.name} (${amountMl} ml) from dashboard`,
        moisture_before: target.moisture,
        moisture_after: roundedAfter,
      });

      await refreshAll({ silent: true });
      await loadSensorsForPlant(plantId);
      toast.success(`Watered ${target.name} — moisture now ${roundedAfter}%`);
      return roundedAfter;
    } catch (err) {
      toast.error(getApiErrorMessage(err, `Failed to water ${target.name}.`));
      return null;
    } finally {
      setBusyPlantIds((prev) => ({ ...prev, [plantId]: false }));
    }
  };

  const resolveAlertItem = async (alertId) => {
    try {
      await resolveAlert(alertId);
      await refreshAll({ silent: true });
      toast.success('Alert marked as resolved');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to resolve alert.'));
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
      toast('Recommendation acknowledged', { icon: '🌿' });
    }
  };

  const addPlant = async (newPlant) => {
    try {
      const created = await createPlant({
        name: newPlant.name,
        scientific_name: newPlant.scientificName || undefined,
        plant_type: newPlant.plantType || 'Tropical',
        location: newPlant.location || 'Living Room',
        moisture: Number(newPlant.moisture),
        target_moisture_min: Number(newPlant.targetMoistureMin ?? 40),
        target_moisture_max: Number(newPlant.targetMoistureMax ?? 70),
        temperature: Number(newPlant.temperature ?? 22.5),
        light_hours: Number(newPlant.lightHours ?? 5.5),
        watering_frequency: Number(newPlant.wateringFrequency ?? 5),
      });
      await refreshAll({ silent: true });
      toast.success(`${created.plant.name} saved to database`);
      return normalizePlant(created.plant);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to register plant.'));
      throw err;
    }
  };

  const removePlant = async (plantId) => {
    const target = plants.find((p) => p.id === plantId);
    try {
      await deletePlant(plantId);
      await refreshAll({ silent: true });
      toast.success(`${target?.name || 'Plant'} removed`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to delete plant.'));
    }
  };

  const runAiDiagnostic = async () => {
    const target =
      plants.find((p) => p.id === featuredPlantId) || plants[0];
    if (!target) {
      toast('No plants available to analyze.');
      return null;
    }

    const toastId = toast.loading(`Running AI Care check on ${target.name}...`);
    try {
      const [agentRes, aiRes] = await Promise.all([
        runModelBasedAnalysis(target.id, {}),
        analyzePlantWithAi(target.id, {}),
      ]);
      await refreshAll({ silent: true });
      toast.success(
        `${target.name}: ${agentRes.decision.action.toUpperCase()} (${aiRes.mode === 'groq' ? 'Groq AI' : 'Fallback'})`,
        { id: toastId }
      );
      return { agentRes, aiRes };
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'AI check failed.'), { id: toastId });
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
