// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { AccessContext } from '../hooks/useAccess';
import type { Capability } from '../services/api';
import { timeline } from './incidents/InvestigationPanel';
import { IncidentDetailPage } from './incidents/IncidentDetailPage';
import { AnalyticsPage } from './analytics/AnalyticsPage';
import { TopologyPage } from './topology/TopologyPage';
import type { IncidentDetail, Service } from '../types';

const start = '2026-01-01T00:00:00Z';
const incident: IncidentDetail = {
  id: 'i', title: 'Checkout delays', status: 'OPEN', severity: 'ERROR', startedAt: start,
  updatedAt: start, rootCauseHypothesis: '', summary: 'Slow requests', affectedServices: ['checkout'],
  moreEvidence: false, moreHistory: false, auditTrail: [],
  relatedEvents: [{ eventId: 'e', occurredAt: start, service: 'checkout', schemaVersion: '1',
    environment: 'test', source: 'test', eventType: 'request', severity: 'WARN', message: 'slow' }],
  relatedAnomalies: [{ id: 'a', service: 'checkout', metric: 'latency', observed: 100, baseline: 10,
    score: 4, detectorVersion: 'v1', thresholdConfig: '{}', windowStart: start, windowEnd: '2026-01-01T00:01:00Z', createdAt: start }],
  evidence: ['same service', 'same trace'].map((explanation, i) => ({ id: String(i), incidentId: 'i',
    eventId: 'e', anomalyId: 'a', type: 'SERVICE_MATCH', weight: 0.25, explanation, createdAt: '2026-01-01T00:02:00Z' })),
  analysis: { dependencies: [], firstObservations: [], candidates: [{ service: 'checkout', anomalies: 1, events: 1, firstWindowEnd: start, lastWindowEnd: start }], related: [] },
};
const service = (name: string, dependencies: string[]): Service => ({
  id: name, name, dependencies, environment: 'prod', tier: 'core', description: '', healthStatus: 'HEALTHY',
  throughputRps: 0, p50LatencyMs: null, p95LatencyMs: null, p99LatencyMs: null, errorRatePercent: 0,
  activeIncidentsCount: 0, recentAnomaliesCount: 0, updatedAt: start,
});
const json = (value: unknown) => new Response(JSON.stringify(value));
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 25)); });
let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); vi.unstubAllGlobals(); });

async function render(page: ReactNode, permissions: Capability[] = ['READ', 'INVESTIGATE', 'RESOLVE']) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const el = document.createElement('div');
  const root = createRoot(el);
  cleanup = () => { act(() => root.unmount()); client.clear(); };
  await act(async () => root.render(<QueryClientProvider client={client}><AccessContext.Provider value={permissions}><MemoryRouter initialEntries={['/incidents/i']}>
    <Routes><Route path="/incidents/:id" element={page} /></Routes>
  </MemoryRouter></AccessContext.Provider></QueryClientProvider>));
  return { el, client };
}

it('recovers incident detail from an outage and distinguishes occurrence, anomaly window and recording times', async () => {
  let finish!: (v: Response) => void;
  vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(() => new Promise<Response>(r => { finish = r; }))
    .mockImplementation(() => Promise.resolve(json(incident))));
  const { el } = await render(<IncidentDetailPage />);
  expect(el.textContent).toContain('Loading incident');
  await act(async () => finish(new Response('{}', { status: 503 }))); await settle();
  expect(el.querySelector('[role=alert]')?.textContent).toContain('Could not load');
  act(() => el.querySelector('button')!.click()); await settle();
  expect(el.textContent).toContain('Root cause is undetermined');
  const labels = Array.from(el.querySelectorAll('li strong'), e => e.textContent);
  expect(labels).toEqual(['Event occurred', 'Anomaly window ended', 'Evidence recorded', 'Evidence recorded']);
  expect(el.textContent).toContain('observed 100, baseline 10');
  expect(el.textContent).toMatch(/1 anomaly, 1 distinct telemetry event\b/);
});

it('shows an empty investigation without inventing a candidate', async () => {
  vi.stubGlobal('fetch', async () => json({ ...incident, evidence: [], relatedAnomalies: [], relatedEvents: [],
    analysis: { dependencies: [], firstObservations: [], candidates: [], related: [] } }));
  const { el } = await render(<IncidentDetailPage />); await settle();
  expect(el.textContent).toContain('No linked telemetry or anomaly observations');
  expect(el.textContent).toContain('No investigation history');
});

it('renders only configured, known dependency endpoints and opens the selected service', async () => {
  vi.stubGlobal('fetch', async (url: string) => json(url === '/api/services'
    ? [service('checkout', [' BILLING ', 'billing', 'missing']), service('billing', []), service('bill', [])]
    : { content: [incident] }));
  const { el } = await render(<TopologyPage />); await settle();
  expect(el.querySelectorAll('svg g[role=button]')).toHaveLength(3);
  expect(el.querySelectorAll('path[marker-end]')).toHaveLength(1);
  act(() => el.querySelector('[aria-label="checkout core | P95: —"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
  expect(el.querySelector('a[href="/services/checkout"]')).toBeTruthy();
  expect(el.querySelector('a[href="/incidents/i"]')?.textContent).toBe('Checkout delays');
});

it('refetches the selected analytics window and distinguishes a zero duration from missing samples', async () => {
  const request = vi.fn(async (url: string) => json({
    investigation: { from: start, until: start, incidents: 1, anomalies: 0, previousIncidents: 4, previousAnomalies: 2, mttaMinutes: null,
      mttrMinutes: url.endsWith('6h') ? 0 : null, acknowledgedSamples: 0, resolvedSamples: url.endsWith('6h') ? 1 : 0,
      severity: [], affected: [], reliability: [] },
    timeSeriesVolume: [], timeSeriesLatency: [], serviceHealthSummary: [], incidentFrequencyByDay: [],
  }));
  vi.stubGlobal('fetch', request);
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  const { el } = await render(<AnalyticsPage />); await settle();
  expect(el.textContent).toContain('No eligible samples');
  act(() => Array.from(el.querySelectorAll('button')).find(b => b.textContent === '6h')!.click());
  await settle();
  expect(request.mock.calls.map(([url]) => url)).toContain('/api/analytics/overview?window=6h');
  expect(el.querySelector('[aria-label="Analytics time window"] [aria-pressed="true"]')?.textContent).toBe('6h');
  expect(el.textContent).toContain('0.0 min');
  expect(el.textContent).toContain('1 resolved incident from this window');
  expect(el.textContent).toContain('4 incidents started, 2 anomaly records created');
});

it('retains an unsaved resolution summary after a failed write and posts only its type and text on retry', async () => {
  const bodies: unknown[] = [];
  vi.stubGlobal('fetch', async (url: string, options?: RequestInit) => {
    if (!url.endsWith('/notes')) return json(incident);
    bodies.push(JSON.parse(String(options?.body)));
    return bodies.length === 1 ? new Response('{}', { status: 503 }) : json(incident);
  });
  const { el } = await render(<IncidentDetailPage />); await settle();
  const select = el.querySelector('select')!;
  act(() => { select.value = 'RESOLUTION_SUMMARY'; select.dispatchEvent(new Event('change', { bubbles: true })); });
  const area = el.querySelector('textarea')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, 'Restored routing');
    area.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const save = el.querySelector<HTMLButtonElement>('form button')!;
  expect(save.disabled).toBe(false);
  act(() => el.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  await settle();
  expect(el.querySelector('[role=alert]')?.textContent).toContain('Could not save');
  expect(area.value).toBe('Restored routing');
  act(() => el.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  await settle();
  expect(bodies).toEqual(Array(2).fill({ type: 'RESOLUTION_SUMMARY', text: 'Restored routing' }));
  expect(area.value).toBe('');
  expect(el.textContent).toContain('Entry saved.');
});

it('places undated legacy evidence after timed observations without dropping its explanation', () => {
  const rows = timeline({ ...incident, evidence: [{ ...incident.evidence[0], createdAt: 'invalid' }] });
  expect(rows[rows.length - 1]?.text).toBe('same service');
  expect(rows[0].label).toBe('Event occurred');
});

it('keeps the evidence visible to a reader and withholds incident mutation controls', async () => {
  vi.stubGlobal('fetch', async () => json(incident));
  const { el } = await render(<IncidentDetailPage />, ['READ']); await settle();
  expect(el.textContent).toContain('Investigation timeline');
  expect(el.querySelector('form')).toBeNull();
  expect(el.textContent).not.toContain('Resolve Incident');
  expect(el.textContent).not.toContain('Acknowledge');
});
