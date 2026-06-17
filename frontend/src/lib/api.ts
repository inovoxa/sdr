import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || '';

export const api = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('chatwoot_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('chatwoot_token');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

// Dashboard stats
export const fetchStats = () => api.get('/api/dashboard/stats').then((r) => r.data);

// Campaigns
export const fetchCampaigns = () => api.get('/api/campaigns').then((r) => r.data);
export const deleteCampaign = (id: string) => api.delete(`/api/campaigns/${id}`).then((r) => r.data);
export const searchLeads = (campaignId: string) =>
  api.post(`/api/campaigns/${campaignId}/search`).then((r) => r.data);

// Leads
export const fetchLeads = (params: Record<string, string>) =>
  api.get('/api/leads', { params }).then((r) => r.data);
export const fetchLead = (id: string) => api.get(`/api/leads/${id}`).then((r) => r.data);

// Pipeline
export const updateStage = (id: string, stage: string, notes?: string) =>
  api.patch(`/api/leads/${id}/stage`, { stage, notes }).then((r) => r.data);
export const pushToChatwoot = (id: string) =>
  api.post(`/api/leads/${id}/push-chatwoot`).then((r) => r.data);

// Messages
export const generateMessage = (leadId: string, type: string) =>
  api.post('/api/messages/generate', { lead_id: leadId, type }).then((r) => r.data);
export const fetchMessages = (leadId: string) =>
  api.get(`/api/messages/${leadId}`).then((r) => r.data);
