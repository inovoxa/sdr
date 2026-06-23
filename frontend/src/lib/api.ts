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

/**
 * Extrai uma mensagem amigável de um erro do axios. Trata os casos de cota
 * (429 = limite do mês, 402 = conta suspensa) que o backend devolve com
 * { error, used, limit, plan }.
 */
export function apiErrorMessage(err: unknown, fallback = 'Algo deu errado. Tente novamente.'): string {
  const data = (err as { response?: { data?: { error?: string; used?: number; limit?: number } } })
    ?.response?.data;
  if (data?.error) {
    if (typeof data.used === 'number' && typeof data.limit === 'number') {
      return `${data.error} (${data.used}/${data.limit})`;
    }
    return data.error;
  }
  return fallback;
}

// Conta / plano / uso (SaaS)
export interface AccountInfo {
  accountId: number;
  plan: string;
  status: string;
  trialEndsAt: string | null;
  isAdmin: boolean;
  period: string;
  limits: { campaigns: number; leadsMonth: number; aiMessagesMonth: number; searchesMonth: number };
  usage: { aiMessages: number; searches: number; leadsCreated: number };
}
export const fetchAccount = (): Promise<AccountInfo> =>
  api.get('/api/account').then((r) => r.data);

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

// Settings (perfil do remetente)
export interface Settings {
  accountId?: number;
  senderName: string | null;
  senderRole: string | null;
  senderPhone: string | null;
  senderEmail: string | null;
  companyName: string | null;
  companyWebsite: string | null;
  promptExtra: string | null;
  _suggested?: boolean;
}
export const fetchSettings = (): Promise<Settings> =>
  api.get('/api/settings').then((r) => r.data);
export const saveSettings = (data: Partial<Settings>): Promise<Settings> =>
  api.put('/api/settings', data).then((r) => r.data);
