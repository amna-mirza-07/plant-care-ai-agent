import axios from 'axios';

function resolveApiBaseUrl() {
  const configured = (import.meta.env.VITE_API_BASE_URL || '').trim();
  if (configured) {
    if (typeof window !== 'undefined' && /^https?:\/\//i.test(configured)) {
      try {
        const parsed = new URL(configured);
        const pageHost = window.location.hostname;
        const devHosts = new Set(['localhost', '127.0.0.1', '192.168.0.110']);
        if (
          pageHost &&
          parsed.hostname !== pageHost &&
          devHosts.has(pageHost) &&
          devHosts.has(parsed.hostname)
        ) {
          return `${parsed.protocol}//${pageHost}:${parsed.port || '5000'}${parsed.pathname}`.replace(
            /\/+$/,
            ''
          );
        }
      } catch {
        // Fallback to configured URL if parsing fails
      }
    }
    return configured.replace(/\/+$/, '');
  }
  if (import.meta.env.DEV) {
    return '/api';
  }
  if (typeof window !== 'undefined' && window.location?.hostname) {
    return `${window.location.protocol}//${window.location.hostname}:5000/api`;
  }
  return 'http://192.168.0.110:5000/api';
}

const API_BASE_URL = resolveApiBaseUrl();
const BACKEND_ORIGIN = /^https?:\/\//i.test(API_BASE_URL)
  ? API_BASE_URL.replace(/\/api$/, '')
  : '';

export function resolveMediaUrl(url) {
  if (!url || typeof url !== 'string') return null;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('/api/')) return `${BACKEND_ORIGIN}${url}`;
  return url;
}

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Keep CSRF token strictly in memory — never in localStorage or sessionStorage.
let inMemoryCsrfToken = null;
let unauthorizedHandler = null;

export function setCsrfToken(token) {
  inMemoryCsrfToken = typeof token === 'string' && token.trim() ? token.trim() : null;
}

export function getCsrfToken() {
  return inMemoryCsrfToken;
}

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === 'function' ? handler : null;
}

api.interceptors.request.use(async (config) => {
  const method = (config.method || 'get').toUpperCase();
  const url = config.url || '';
  const isStateChanging = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
  const isAuthBootstrap =
    url.includes('/auth/login') ||
    url.includes('/auth/register') ||
    url.includes('/auth/csrf');

  if (isStateChanging && !isAuthBootstrap && !inMemoryCsrfToken) {
    await fetchCsrfToken().catch(() => null);
  }

  if (isStateChanging && inMemoryCsrfToken) {
    config.headers = config.headers || {};
    config.headers['X-CSRF-Token'] = inMemoryCsrfToken;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const url = error?.config?.url || '';
    const isAuthProbe =
      url.includes('/auth/login') ||
      url.includes('/auth/register') ||
      url.includes('/auth/logout') ||
      url.includes('/auth/me') ||
      url.includes('/auth/csrf');

    if (status === 401 && !isAuthProbe) {
      setCsrfToken(null);
      if (unauthorizedHandler) {
        unauthorizedHandler();
      }
    }
    return Promise.reject(error);
  }
);

export function getApiErrorMessage(
  error,
  fallback = "Something didn't go through. Please try again."
) {
  if (error?.isCookiePersistenceError && error?.message) {
    return error.message;
  }
  if (error?.code === 'ECONNABORTED') {
    return 'The garden server took too long to respond. Please try again in a moment.';
  }

  if (!error?.response) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return 'Your device appears to be offline. Check your connection and try again.';
    }
    if (import.meta.env.DEV) {
      const target = api.defaults.baseURL;
      const origin =
        typeof window !== 'undefined' ? window.location.origin : 'this browser';
      return `Unable to reach the backend at ${target} (network error or CORS blocked from ${origin}). Ensure the backend is running and allows this origin.`;
    }
    return "We couldn't reach your garden app right now. Please make sure it's running and try again.";
  }

  const status = error.response.status;
  const serverMessage = error.response.data?.error;

  if (status === 401) {
    return serverMessage || 'Authentication failed. Please sign in again.';
  }
  if (status === 403) {
    if (typeof serverMessage === 'string' && serverMessage.toLowerCase().includes('csrf')) {
      return import.meta.env.DEV
        ? `Security check failed (403 CSRF): ${serverMessage}`
        : 'Your security token expired. Please refresh the page and try again.';
    }
    return serverMessage || "You don't have permission to make that change.";
  }
  if (status === 404) {
    return serverMessage || "We couldn't find that plant or item anymore.";
  }
  if (status >= 500) {
    if (import.meta.env.DEV) {
      return `Server error (${status}): ${serverMessage || 'Check the backend server logs.'}`;
    }
    return 'Something went wrong on our side. Please try again in a moment.';
  }
  if (typeof serverMessage === 'string' && serverMessage.trim()) {
    return serverMessage;
  }
  return fallback;
}

// Auth & Account
export const registerAccount = async (payload) => {
  if (!inMemoryCsrfToken) {
    await fetchCsrfToken().catch(() => null);
  }
  return api.post('/auth/register', payload).then((r) => {
    if (r.data?.csrf_token) setCsrfToken(r.data.csrf_token);
    return r.data;
  });
};

export const loginAccount = async (payload) => {
  if (!inMemoryCsrfToken) {
    await fetchCsrfToken().catch(() => null);
  }
  return api.post('/auth/login', payload).then((r) => {
    if (r.data?.csrf_token) setCsrfToken(r.data.csrf_token);
    return r.data;
  });
};

export const logoutAccount = async () => {
  if (!inMemoryCsrfToken) {
    await fetchCsrfToken().catch(() => null);
  }
  return api.post('/auth/logout').then((r) => {
    setCsrfToken(null);
    return r.data;
  });
};

export const fetchCurrentUser = () =>
  api.get('/auth/me').then((r) => {
    if (r.data?.csrf_token) setCsrfToken(r.data.csrf_token);
    return r.data;
  });

export const fetchCsrfToken = () =>
  api.get('/auth/csrf').then((r) => {
    setCsrfToken(r.data?.csrf_token || null);
    return r.data;
  });

export const updateGrowingProfile = (payload) =>
  api.put('/auth/growing-profile', payload).then((r) => r.data);

export const updateAccountPreferences = (payload) =>
  api.patch('/auth/preferences', payload).then((r) => r.data);

// Health
export const fetchBackendHealth = () => api.get('/health').then((r) => r.data);
export const fetchAiHealth = () => api.get('/ai/health').then((r) => r.data);

// Public Demo Garden (Read-only)
export const fetchDemoGarden = () => api.get('/garden/demo').then((r) => r.data);

// Personal Garden (Authenticated)
export const fetchGardenDashboard = () =>
  api.get('/garden/dashboard').then((r) => r.data);
export const fetchGardenPlants = (params = {}) =>
  api.get('/garden/plants', { params }).then((r) => r.data);
export const fetchGardenPlantById = (plantId) =>
  api.get(`/garden/plants/${plantId}`).then((r) => r.data);
export const createGardenPlant = (payload) =>
  api.post('/garden/plants', payload).then((r) => r.data);
export const updateGardenPlant = (plantId, payload) =>
  api.put(`/garden/plants/${plantId}`, payload).then((r) => r.data);
export const deleteGardenPlant = (plantId) =>
  api.delete(`/garden/plants/${plantId}`).then((r) => r.data);
export const waterGardenPlant = (plantId, payload = {}) =>
  api.post(`/garden/plants/${plantId}/water`, payload).then((r) => r.data);
export const submitGardenOnboarding = (choice) =>
  api.post('/garden/onboarding', { choice }).then((r) => r.data);
export const checkInGardenPlant = (plantId, payload) =>
  api.post(`/garden/plants/${plantId}/check-in`, payload).then((r) => r.data);
export const fetchPlantActivities = (plantId, limit = 50) =>
  api
    .get(`/garden/plants/${plantId}/activities`, { params: { limit } })
    .then((r) => r.data);
export const fetchPlantMonitoring = (plantId) =>
  api.get(`/garden/plants/${plantId}/monitoring`).then((r) => r.data);
export const fetchGardenMonitoring = () =>
  api.get('/garden/monitoring').then((r) => r.data);
export const uploadPlantPhoto = (plantId, formData) =>
  api
    .post(`/garden/plants/${plantId}/photos`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    .then((r) => r.data);
export const fetchPlantPhotos = (plantId) =>
  api.get(`/garden/plants/${plantId}/photos`).then((r) => r.data);
export const deletePlantPhoto = (plantId, photoId) =>
  api.delete(`/garden/plants/${plantId}/photos/${photoId}`).then((r) => r.data);

// Sensors
export const fetchSensors = (plantId, limit = 60) =>
  api.get(`/sensors/${plantId}`, { params: { limit } }).then((r) => r.data);
export const createSensorReading = (plantId, payload) =>
  api.post(`/sensors/${plantId}`, payload).then((r) => r.data);

// Alerts
export const fetchAlerts = (params = {}) =>
  api.get('/alerts', { params }).then((r) => r.data);
export const resolveAlert = (alertId) =>
  api.patch(`/alerts/${alertId}/resolve`).then((r) => r.data);

// Care Actions
export const fetchCareActions = (params = {}) =>
  api.get('/care-actions', { params }).then((r) => r.data);
export const createCareAction = (payload) =>
  api.post('/care-actions', payload).then((r) => r.data);

// Agents
export const runSimpleReflexAnalysis = (plantId, payload = {}) =>
  api.post(`/agents/simple-reflex/analyze/${plantId}`, payload).then((r) => r.data);
export const runModelBasedAnalysis = (plantId, payload = {}) =>
  api.post(`/agents/model-based/analyze/${plantId}`, payload).then((r) => r.data);
export const fetchAgentDecisions = (plantId, params = {}) =>
  api.get(`/agents/decisions/${plantId}`, { params }).then((r) => r.data);
export const compareAgents = (payload = {}) =>
  api.post('/agents/compare', payload).then((r) => r.data);

// AI (Groq + Fallback)
export const sendAiChat = (payload) =>
  api.post('/ai/chat', payload).then((r) => r.data);
export const analyzePlantWithAi = (plantId, payload = {}) =>
  api.post(`/ai/plants/${plantId}/analyze`, payload).then((r) => r.data);
export const explainDecisionWithAi = (plantId, payload = {}) =>
  api.post(`/ai/plants/${plantId}/explain-decision`, payload).then((r) => r.data);

export default api;
