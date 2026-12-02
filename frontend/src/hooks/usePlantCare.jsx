import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import toast from 'react-hot-toast';
import {
  analyzePlantWithAi,
  createGardenPlant,
  deleteGardenPlant,
  fetchAiHealth,
  fetchAlerts,
  fetchCareActions,
  fetchCsrfToken,
  fetchCurrentUser,
  fetchDemoGarden,
  fetchGardenDashboard,
  fetchGardenMonitoring,
  fetchGardenPlants,
  fetchSensors,
  getApiErrorMessage,
  loginAccount,
  logoutAccount,
  registerAccount,
  resolveAlert,
  resolveMediaUrl,
  runModelBasedAnalysis,
  setCsrfToken,
  setUnauthorizedHandler,
  submitGardenOnboarding,
  updateAccountPreferences,
  updateGardenPlant,
  updateGrowingProfile,
  waterGardenPlant,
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

export const SOIL_CONDITION_LABELS = {
  wet: 'Soil is wet',
  slightly_moist: 'Soil is slightly moist',
  dry: 'Soil is dry',
  not_checked: 'I have not checked',
};

export const PLANT_CONDITION_LABELS = {
  healthy: 'Looking healthy',
  drooping: 'Leaves drooping',
  yellowing_leaves: 'Yellowing leaves',
  brown_tips: 'Brown leaf tips',
  pest_signs: 'Possible pest signs',
  recovering: 'Recovering',
  new_growth: 'Showing new growth',
};

export const SUNLIGHT_LABELS = {
  low_shade: 'Mostly shade',
  partial_sun: 'Part sun & shade',
  bright_indirect: 'Bright indirect light',
  full_sun: 'Full direct sun',
};

export function normalizePlant(raw) {
  const tMin = Number(raw.target_moisture_min ?? 40);
  const tMax = Number(raw.target_moisture_max ?? 70);
  const moisture = Number(raw.moisture ?? 0);
  const lightHours = Number(raw.light_hours ?? 5);
  const freq = Number(raw.watering_frequency ?? 5);
  const soilCondition = raw.soil_condition || 'not_checked';
  const plantCondition = raw.plant_condition || 'healthy';
  const sunlightExposure = raw.sunlight_exposure || 'bright_indirect';
  const temperatureKnown = Boolean(raw.temperature_known);

  let notes = `Reported soil: ${SOIL_CONDITION_LABELS[soilCondition] || 'Not checked yet'}.`;
  if (raw.care_notes) {
    notes = raw.care_notes;
  } else if (soilCondition === 'dry') {
    notes = 'Your last update says the soil is dry — check if it is ready for water.';
  } else if (soilCondition === 'wet') {
    notes = 'Your last update says the soil is wet — hold off on watering until it dries down.';
  }

  return {
    id: raw.id,
    userId: raw.user_id ?? null,
    isDemo: Boolean(raw.is_demo),
    photoUrl: resolveMediaUrl(raw.photo_url),
    name: raw.name,
    scientificName: raw.scientific_name || raw.plant_type || 'Houseplant',
    plantType: raw.plant_type || 'Houseplant',
    location: raw.location,
    environment: raw.environment || 'indoor',
    potOrArea: raw.pot_or_area || '',
    soilType: raw.soil_type || '',
    soilCondition,
    soilConditionLabel: SOIL_CONDITION_LABELS[soilCondition] || 'Not checked yet',
    sunlightExposure,
    sunlightLabel: SUNLIGHT_LABELS[sunlightExposure] || 'Bright indirect light',
    temperatureKnown,
    plantCondition,
    plantConditionLabel: PLANT_CONDITION_LABELS[plantCondition] || 'Looking healthy',
    careNotes: raw.care_notes || '',
    lastSoilCheckAt: raw.last_soil_check_at || null,
    lastSoilCheckLabel: formatRelativeTime(raw.last_soil_check_at),
    status: raw.status || 'Healthy',
    friendlyStatus: getFriendlyStatus(raw.status || 'Healthy'),
    healthScore: Number(raw.health_score ?? 90),
    moisture,
    optimalMoisture: [tMin, tMax],
    targetMoistureMin: tMin,
    targetMoistureMax: tMax,
    temperature: Number(raw.temperature ?? 22),
    lightHours,
    lightLevel: SUNLIGHT_LABELS[sunlightExposure] || (
      lightHours >= 6
        ? 'Bright, indirect light'
        : lightHours >= 4
          ? 'Medium light'
          : 'Gentle shade'
    ),
    wateringIntervalDays: freq,
    lastWateredIso: raw.last_watered,
    lastWatered: formatRelativeTime(raw.last_watered),
    nextWatering: computeNextWatering(raw.last_watered, freq, raw.status),
    potSize: raw.pot_or_area || raw.plant_type || 'Home Plant',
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
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);

  const [plants, setPlants] = useState([]);
  const [dashboardData, setDashboardData] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [careActions, setCareActions] = useState([]);
  const [sensorHistoryMap, setSensorHistoryMap] = useState({});
  const [sensorLoadingId, setSensorLoadingId] = useState(null);

  const [demoPlants, setDemoPlants] = useState([]);
  const [demoDashboard, setDemoDashboard] = useState(null);
  const [demoMonitoringByPlant, setDemoMonitoringByPlant] = useState({});
  const [demoReadingsByPlant, setDemoReadingsByPlant] = useState({});
  const [gardenMonitoring, setGardenMonitoring] = useState(null);
  const [demoLoading, setDemoLoading] = useState(true);
  const [demoError, setDemoError] = useState(null);

  const [aiHealth, setAiHealth] = useState(null);
  const [featuredPlantId, setFeaturedPlantId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [busyPlantIds, setBusyPlantIds] = useState({});

  const userRef = useRef(user);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const clearPrivateGardenState = useCallback(() => {
    setPlants([]);
    setDashboardData(null);
    setGardenMonitoring(null);
    setAlerts([]);
    setCareActions([]);
    setSensorHistoryMap({});
    setFeaturedPlantId(null);
    setError(null);
  }, []);

  // Handle expired sessions gracefully when any protected API returns 401
  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (userRef.current) {
        setUser(null);
        clearPrivateGardenState();
        setSessionExpired(true);
        toast.error('Your session expired. Please sign in again.');
      }
    });
    return () => setUnauthorizedHandler(null);
  }, [clearPrivateGardenState]);

  const loadDemoGarden = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setDemoLoading(true);
    setDemoError(null);
    try {
      const res = await fetchDemoGarden();
      setDemoPlants((res.plants || []).map(normalizePlant));
      setDemoDashboard(res.dashboard || null);
      setDemoMonitoringByPlant(res.monitoring_by_plant || {});
      setDemoReadingsByPlant(res.recent_readings_by_plant || {});
      return res;
    } catch (err) {
      const msg = getApiErrorMessage(err, "Couldn't load the Example Garden right now.");
      setDemoError(msg);
      return null;
    } finally {
      if (!silent) setDemoLoading(false);
    }
  }, []);

  const loadSensorsForPlant = useCallback(
    async (plantId) => {
      if (!plantId || !userRef.current) return [];
      setSensorLoadingId(plantId);
      try {
        const res = await fetchSensors(plantId, 60);
        const readings = res.readings || [];
        setSensorHistoryMap((prev) => ({ ...prev, [plantId]: readings }));
        return readings;
      } catch (err) {
        if (err?.response?.status !== 401) {
          toast.error(getApiErrorMessage(err, "Couldn't load soil history right now."));
        }
        return [];
      } finally {
        setSensorLoadingId((curr) => (curr === plantId ? null : curr));
      }
    },
    []
  );

  const refreshAll = useCallback(
    async ({ silent = false, activeUser = userRef.current } = {}) => {
      if (!activeUser) {
        clearPrivateGardenState();
        return;
      }
      if (!silent) setLoading(true);
      setError(null);
      try {
        const [dashRes, plantsRes, alertsRes, actionsRes, monitoringRes, aiHealthRes] =
          await Promise.all([
            fetchGardenDashboard(),
            fetchGardenPlants(),
            fetchAlerts(),
            fetchCareActions({ limit: 40 }),
            fetchGardenMonitoring().catch(() => null),
            fetchAiHealth().catch(() => null),
          ]);

        const normalizedPlants = (plantsRes.plants || []).map(normalizePlant);
        setDashboardData(dashRes);
        setPlants(normalizedPlants);
        setAlerts(alertsRes.alerts || []);
        setCareActions(actionsRes.care_actions || []);
        if (monitoringRes) setGardenMonitoring(monitoringRes);
        if (aiHealthRes) setAiHealth(aiHealthRes);

        setFeaturedPlantId((prevId) => {
          if (prevId && normalizedPlants.some((p) => p.id === prevId)) {
            return prevId;
          }
          return normalizedPlants[0]?.id ?? null;
        });
      } catch (err) {
        if (err?.response?.status === 401) return;
        const msg = getApiErrorMessage(
          err,
          "We couldn't connect to your garden right now."
        );
        setError(msg);
        if (!silent) toast.error(msg);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [clearPrivateGardenState]
  );

  // Restore session on page refresh + load public Example Garden
  useEffect(() => {
    let cancelled = false;
    loadDemoGarden();
    async function restoreSession() {
      setAuthLoading(true);
      try {
        const res = await fetchCurrentUser();
        if (cancelled) return;
        const restoredUser = res.user || null;
        setUser(restoredUser);
        setSessionExpired(false);
        if (restoredUser) {
          await refreshAll({ activeUser: restoredUser });
        }
      } catch {
        if (cancelled) return;
        setCsrfToken(null);
        userRef.current = null;
        setUser(null);
        clearPrivateGardenState();
        fetchCsrfToken().catch(() => null);
      } finally {
        if (!cancelled) {
          setAuthLoading(false);
        }
      }
    }
    restoreSession();
    return () => {
      cancelled = true;
    };
  }, [clearPrivateGardenState, loadDemoGarden, refreshAll]);

  useEffect(() => {
    if (user && featuredPlantId) {
      loadSensorsForPlant(featuredPlantId);
    }
  }, [user, featuredPlantId, loadSensorsForPlant]);

  const register = async (payload) => {
    await fetchCsrfToken().catch(() => null);
    const res = await registerAccount(payload);
    let verifiedUser = res.user;
    try {
      const meRes = await fetchCurrentUser();
      verifiedUser = meRes.user || res.user;
    } catch {
      const err = new Error(
        'Your browser did not save the session cookie after registration. Please make sure cookies are enabled and try again.'
      );
      err.isCookiePersistenceError = true;
      throw err;
    }
    setSessionExpired(false);
    userRef.current = verifiedUser;
    setUser(verifiedUser);
    await refreshAll({ activeUser: verifiedUser });
    return verifiedUser;
  };

  const login = async (payload) => {
    await fetchCsrfToken().catch(() => null);
    const res = await loginAccount(payload);
    let verifiedUser = res.user;
    try {
      const meRes = await fetchCurrentUser();
      verifiedUser = meRes.user || res.user;
    } catch {
      const err = new Error(
        'Your browser did not save the session cookie after signing in. Please make sure cookies are enabled and try again.'
      );
      err.isCookiePersistenceError = true;
      throw err;
    }
    setSessionExpired(false);
    userRef.current = verifiedUser;
    setUser(verifiedUser);
    await refreshAll({ activeUser: verifiedUser });
    return verifiedUser;
  };

  const logout = async () => {
    try {
      await logoutAccount();
    } catch {
      // Clear local session state even if server session already expired
      setCsrfToken(null);
    }
    setUser(null);
    setSessionExpired(false);
    clearPrivateGardenState();
    await loadDemoGarden({ silent: true });
    toast.success('Signed out safely');
  };

  const completeOnboarding = async (choice) => {
    const res = await submitGardenOnboarding(choice);
    setUser(res.user);
    await refreshAll({ activeUser: res.user });
    return res;
  };

  const saveGrowingProfile = async (payload) => {
    const res = await updateGrowingProfile(payload);
    setUser(res.user);
    return res.user;
  };

  const savePreferences = async (payload) => {
    const res = await updateAccountPreferences(payload);
    setUser(res.user);
    return res.user;
  };

  const waterPlant = async (plantId, options = {}) => {
    if (!userRef.current) return null;
    const target = plants.find((p) => p.id === plantId);
    if (!target || target.isDemo) return null;

    const payload =
      typeof options === 'number'
        ? { amount_ml: options }
        : {
            ...(options.amountMl ? { amount_ml: Number(options.amountMl) } : {}),
            ...(options.soilConditionBefore
              ? { soil_condition_before: options.soilConditionBefore }
              : {}),
            ...(options.wateredAt ? { watered_at: options.wateredAt } : {}),
            ...(options.note?.trim() ? { note: options.note.trim() } : {}),
          };

    setBusyPlantIds((prev) => ({ ...prev, [plantId]: true }));
    try {
      const res = await waterGardenPlant(plantId, payload);
      const updatedMoisture = res.plant?.moisture ?? target.moisture;
      await refreshAll({ silent: true });
      await loadSensorsForPlant(plantId);
      toast.success(`Watering recorded for ${target.name}!`);
      return updatedMoisture;
    } catch (err) {
      toast.error(getApiErrorMessage(err, `Couldn't record watering for ${target.name}.`));
      return null;
    } finally {
      setBusyPlantIds((prev) => ({ ...prev, [plantId]: false }));
    }
  };

  const resolveAlertItem = async (alertId) => {
    if (!userRef.current) return;
    try {
      await resolveAlert(alertId);
      await refreshAll({ silent: true });
      toast.success('Marked as handled');
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't update that reminder."));
    }
  };

  const applyRecommendation = async (recId) => {
    if (!userRef.current) return;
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
    if (!userRef.current) return;
    const recs = buildRecommendations(plants, alerts);
    const rec = recs.find((r) => r.id === recId);
    if (rec?.alertId) {
      await resolveAlertItem(rec.alertId);
    } else {
      toast('Tip noted!', { icon: '🌿' });
    }
  };

  const addPlant = async (newPlant) => {
    if (!userRef.current) {
      throw new Error('Please sign in to add plants.');
    }
    try {
      const tempVal =
        newPlant.temperature === '' || newPlant.temperature === null || newPlant.temperature === undefined
          ? null
          : Number(newPlant.temperature);
      const created = await createGardenPlant({
        name: newPlant.name,
        scientific_name: newPlant.scientificName || undefined,
        plant_type: newPlant.plantType || 'Houseplant',
        location: newPlant.location || 'Living Room',
        environment: newPlant.environment || 'indoor',
        pot_or_area: newPlant.potOrArea || undefined,
        soil_type: newPlant.soilType || undefined,
        soil_condition: newPlant.soilCondition || 'not_checked',
        sunlight_exposure: newPlant.sunlightExposure || 'bright_indirect',
        temperature: tempVal,
        plant_condition: newPlant.plantCondition || 'healthy',
        watering_frequency: Number(newPlant.wateringFrequency ?? 5),
        care_notes: newPlant.careNotes || undefined,
        ...(newPlant.moisture !== undefined && newPlant.moisture !== ''
          ? { moisture: Number(newPlant.moisture) }
          : {}),
        target_moisture_min: Number(newPlant.targetMoistureMin ?? 40),
        target_moisture_max: Number(newPlant.targetMoistureMax ?? 70),
      });
      await refreshAll({ silent: true });
      toast.success(`Added ${created.plant.name} to your garden`);
      return normalizePlant(created.plant);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't add your plant right now."));
      throw err;
    }
  };

  const editPlant = async (plantId, updates) => {
    if (!userRef.current) {
      throw new Error('Please sign in to edit plants.');
    }
    try {
      const tempVal =
        updates.temperature === '' || updates.temperature === null || updates.temperature === undefined
          ? null
          : Number(updates.temperature);
      const res = await updateGardenPlant(plantId, {
        name: updates.name,
        scientific_name: updates.scientificName || null,
        plant_type: updates.plantType || 'Houseplant',
        location: updates.location,
        environment: updates.environment || 'indoor',
        pot_or_area: updates.potOrArea || null,
        soil_type: updates.soilType || null,
        soil_condition: updates.soilCondition || 'not_checked',
        sunlight_exposure: updates.sunlightExposure || 'bright_indirect',
        temperature: tempVal,
        plant_condition: updates.plantCondition || 'healthy',
        watering_frequency: Number(updates.wateringFrequency ?? 5),
        care_notes: updates.careNotes || null,
      });
      await refreshAll({ silent: true });
      toast.success(`Saved updates for ${res.plant.name}`);
      return normalizePlant(res.plant);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't save those plant changes."));
      throw err;
    }
  };

  const removePlant = async (plantId) => {
    if (!userRef.current) return;
    const target = plants.find((p) => p.id === plantId);
    if (!target || target.isDemo) return;
    try {
      await deleteGardenPlant(plantId);
      await refreshAll({ silent: true });
      toast.success(`Removed ${target?.name || 'plant'} from your garden`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Couldn't remove that plant."));
    }
  };

  const runAiDiagnostic = async () => {
    if (!userRef.current) return null;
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
        user,
        isAuthenticated: Boolean(user),
        authLoading,
        sessionExpired,
        setSessionExpired,
        register,
        login,
        logout,
        completeOnboarding,
        saveGrowingProfile,
        savePreferences,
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
        demoPlants,
        demoDashboard,
        demoMonitoringByPlant,
        demoReadingsByPlant,
        gardenMonitoring,
        demoLoading,
        demoError,
        loadDemoGarden,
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
        editPlant,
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
