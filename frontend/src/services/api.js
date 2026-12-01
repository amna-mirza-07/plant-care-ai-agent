import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api',
  timeout: 20000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function getApiErrorMessage(
  error,
  fallback = "Something didn't go through. Please try again."
) {
  if (error?.code === 'ECONNABORTED') {
    return 'That took a little too long. Please try again in a moment.';
  }
  if (!error?.response) {
    return "We couldn't reach your garden app right now. Please make sure it's running and try again.";
  }
  const status = error.response.status;
  const serverMessage = error.response.data?.error;
  if (status === 404) {
    return "We couldn't find that plant or item anymore.";
  }
  if (status >= 500) {
    return 'Something went wrong on our side. Please try again in a moment.';
  }
  if (typeof serverMessage === 'string' && serverMessage.trim()) {
    return serverMessage;
  }
  return fallback;
}

// Health
export const fetchBackendHealth = () => api.get('/health').then((r) => r.data);
export const fetchAiHealth = () => api.get('/ai/health').then((r) => r.data);

// Dashboard
export const fetchDashboard = () => api.get('/dashboard').then((r) => r.data);

// Plants CRUD
export const fetchPlants = (params = {}) =>
  api.get('/plants', { params }).then((r) => r.data);
export const fetchPlantById = (plantId) =>
  api.get(`/plants/${plantId}`).then((r) => r.data);
export const createPlant = (payload) =>
  api.post('/plants', payload).then((r) => r.data);
export const updatePlant = (plantId, payload) =>
  api.put(`/plants/${plantId}`, payload).then((r) => r.data);
export const deletePlant = (plantId) =>
  api.delete(`/plants/${plantId}`).then((r) => r.data);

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
