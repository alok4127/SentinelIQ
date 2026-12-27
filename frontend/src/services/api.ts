import {
  EventEnvelope,
  Incident,
  IncidentDetail,
  Anomaly,
  Service,
  AnalyticsOverview,
  SystemHealth,
  SimulatorStatus,
} from '../types';

const capabilities = ['READ', 'INGEST', 'INVESTIGATE', 'RESOLVE', 'OPERATE'] as const;
export type Capability = typeof capabilities[number];

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

const BASE_URL = '/api';

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${url}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.method === 'POST' ? { 'X-SentinelIQ-Request': '1' } : {}),
      ...options?.headers,
    },
  });

  if (!res.ok) {
    const errorBody = await res.json().catch(() => ({ message: res.statusText }));
    throw new ApiError(res.status, errorBody?.message || `Request failed with status ${res.status}`);
  }

  return res.json();
}

export const api = {
  getAccess: async () => {
    const info = await fetchJson<{ mode: 'certificate' | 'development'; subject: string | null; permissions: Capability[] }>('/access');
    if (!info || !['certificate', 'development'].includes(info.mode) || !Array.isArray(info.permissions) ||
        !info.permissions.includes('READ') ||
        !info.permissions.every(permission => capabilities.includes(permission))) {
      throw new Error('Invalid access policy response');
    }
    return info;
  },

  // Ingest
  ingestEvents: (events: EventEnvelope[]) =>
    fetchJson<{ accepted: number; rejected: number; duplicates: number }>('/ingest/events', {
      method: 'POST',
      body: JSON.stringify({ events }),
    }),

  // Events
  getEvents: (params?: {
    service?: string;
    severity?: string;
    eventType?: string;
    search?: string;
    from?: string;
    to?: string;
    page?: number;
    size?: number;
  }) => {
    const query = new URLSearchParams();
    if (params?.service) query.set('service', params.service);
    if (params?.severity) query.set('severity', params.severity);
    if (params?.eventType) query.set('eventType', params.eventType);
    if (params?.search) query.set('search', params.search);
    if (params?.from) query.set('from', params.from);
    if (params?.to) query.set('to', params.to);
    if (params?.page !== undefined) query.set('page', params.page.toString());
    if (params?.size !== undefined) query.set('size', params.size.toString());
    return fetchJson<{ content: EventEnvelope[]; totalElements: number; totalPages: number }>(`/events?${query}`);
  },

  getEventById: (id: string) => fetchJson<EventEnvelope>(`/events/${encodeURIComponent(id)}`),

  // Anomalies
  getAnomalies: (page = 0, size = 25, service?: string) =>
    fetchJson<{ content: Anomaly[]; totalElements: number; totalPages: number }>(`/anomalies?page=${page}&size=${size}${service ? `&service=${encodeURIComponent(service)}` : ''}`),

  getAnomalyById: (id: string) => fetchJson<Anomaly>(`/anomalies/${encodeURIComponent(id)}`),

  // Incidents
  getIncidents: (params?: {
    active?: boolean;
    search?: string;
    status?: string;
    severity?: string;
    service?: string;
    from?: string;
    to?: string;
    page?: number;
    size?: number;
  }) => {
    const query = new URLSearchParams();
    if (params?.active) query.set('active', 'true');
    if (params?.search) query.set('search', params.search);
    if (params?.status) query.set('status', params.status);
    if (params?.severity) query.set('severity', params.severity);
    if (params?.service) query.set('service', params.service);
    if (params?.from) query.set('from', params.from);
    if (params?.to) query.set('to', params.to);
    if (params?.page !== undefined) query.set('page', params.page.toString());
    if (params?.size !== undefined) query.set('size', params.size.toString());
    return fetchJson<{ content: Incident[]; totalElements: number; totalPages: number }>(`/incidents?${query}`);
  },

  getIncidentById: (id: string, evidencePage = 0, historyPage = 0) =>
    fetchJson<IncidentDetail>(`/incidents/${encodeURIComponent(id)}?evidencePage=${evidencePage}&historyPage=${historyPage}`),

  addIncidentNote: (id: string, type: string, text: string) =>
    fetchJson<IncidentDetail>(`/incidents/${encodeURIComponent(id)}/notes`, {
      method: 'POST', body: JSON.stringify({ type, text }),
    }),

  acknowledgeIncident: (id: string) =>
    fetchJson<IncidentDetail>(`/incidents/${id}/acknowledge`, {
      method: 'POST',
    }),

  investigateIncident: (id: string) =>
    fetchJson<IncidentDetail>(`/incidents/${id}/investigate`, {
      method: 'POST',
    }),

  resolveIncident: (id: string) =>
    fetchJson<IncidentDetail>(`/incidents/${id}/resolve`, {
      method: 'POST',
    }),

  reopenIncident: (id: string) =>
    fetchJson<IncidentDetail>(`/incidents/${id}/reopen`, {
      method: 'POST',
    }),

  // Services
  getServices: () => fetchJson<Service[]>('/services'),
  getServiceByName: (name: string) => fetchJson<Service>(`/services/${encodeURIComponent(name)}`),

  // Analytics
  getAnalyticsOverview: (window = '1h', signal?: AbortSignal) =>
    fetchJson<AnalyticsOverview>(`/analytics/overview?window=${encodeURIComponent(window)}`, { signal }),

  // System Health
  getSystemHealth: () => fetchJson<SystemHealth>('/system/health'),

  // Simulator
  startSimulator: (scenario: string, eventsPerSecond = 10, durationSeconds = 60) =>
    fetchJson<SimulatorStatus>('/simulator/start', {
      method: 'POST',
      body: JSON.stringify({ scenario, eventsPerSecond, durationSeconds }),
    }),

  stopSimulator: () =>
    fetchJson<SimulatorStatus>('/simulator/stop', {
      method: 'POST',
    }),

  getSimulatorStatus: () => fetchJson<SimulatorStatus>('/simulator/status'),
};
