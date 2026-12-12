// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { ServiceDetailPage } from './services/ServiceDetailPage';
import { SimulatorPage } from './simulator/SimulatorPage';
import { TopologyPage } from './topology/TopologyPage';
import { SettingsPage } from './settings/SettingsPage';

it.each([
  { Page: TopologyPage, resource: 'the service catalog', title: 'Service Topology Graph' },
  { Page: SimulatorPage, resource: 'simulator status', title: 'Telemetry Pipeline Simulator' },
])('recovers $resource from a 503 and retains the last data on a failed refresh', async ({ Page, resource, title }) => {
  let offline = true;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', async (url: string) => {
    if (offline) return new Response('{}', { status: 503 });
    const body = url === '/api/services' ? [] : url === '/api/simulator/status'
      ? { running: false, remainingSeconds: 0 } : { content: [], totalElements: 0 };
    return new Response(JSON.stringify(body));
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const el = document.createElement('div');
  const root = createRoot(el);
  const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 15)); });
  try {
    await act(async () => root.render(<MemoryRouter><QueryClientProvider client={client}><Page /></QueryClientProvider></MemoryRouter>));
    await settle();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Could not load ' + resource);
    offline = false;
    await act(async () => el.querySelector('button')!.click());
    await settle();
    expect(el.textContent).toContain(title);
    offline = true;
    await act(async () => { await client.invalidateQueries(); });
    await settle();
    expect(el.textContent).toContain(title);
    expect(el.textContent).toContain('Showing the last available data');
  } finally {
    act(() => root.unmount());
    client.clear();
    vi.unstubAllGlobals();
  }
});

it('switches the settings theme using the labeled controls with the API offline', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const request = vi.fn().mockRejectedValue(new Error('offline'));
  vi.stubGlobal('fetch', request);
  const el = document.createElement('div');
  const root = createRoot(el);
  try {
    await act(async () => root.render(<SettingsPage />));
    for (const mode of ['Light', 'Dark']) {
      const button = [...el.querySelectorAll('button')].find(b => b.textContent?.trim() === mode)!;
      act(() => button.click());
      expect(button.getAttribute('aria-pressed')).toBe('true');
      expect(localStorage.getItem('sentineliq_theme')).toBe(mode.toLowerCase());
    }
    expect(request).not.toHaveBeenCalled();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it('distinguishes pending, failed, empty and stale service anomaly history', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const name = 'orders#blue';
  let finish!: (r: Response) => void;
  const requests: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    requests.push(url);
    if (url.startsWith('/api/anomalies?')) return new Promise<Response>(resolve => { finish = resolve; });
    if (url === '/api/services/orders%23blue') return new Response(JSON.stringify({
      name, healthStatus: 'HEALTHY', throughputRps: 1, errorRatePercent: 0, dependencies: ['db#one'],
    }));
    return new Response('{}', { status: 404 });
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const el = document.createElement('div');
  const root = createRoot(el);
  const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 15)); });
  async function respond(body: unknown, status = 200) {
    await act(async () => finish(new Response(JSON.stringify(body), { status })));
    await settle();
  }
  try {
    await act(async () => root.render(<MemoryRouter initialEntries={['/services/orders%23blue']}>
      <QueryClientProvider client={client}><Routes><Route path="/services/:name" element={<ServiceDetailPage />} /></Routes></QueryClientProvider>
    </MemoryRouter>));
    await settle();
    expect(el.textContent).toContain('Loading recent anomalies');
    expect(el.textContent).not.toContain('No recent statistical anomalies');
    expect(el.querySelector('a[href="/services/db%23one"]')).toBeTruthy();
    await respond({}, 503);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Could not load service anomalies');
    expect(el.textContent).not.toContain('No recent statistical anomalies');
    await act(async () => el.querySelector('button')!.click());
    await respond({ content: [] });
    expect(el.textContent).toContain('No recent statistical anomalies');
    await act(async () => { void client.invalidateQueries({ queryKey: ['anomalies'] }); });
    await respond({ content: [{ id: 'a', service: name, metric: 'latency', score: 3, observed: 90, baseline: 30 }] });
    await act(async () => { void client.invalidateQueries({ queryKey: ['anomalies'] }); });
    await respond({}, 503);
    expect(el.textContent).toContain('Anomaly refresh failed');
    expect(el.textContent).toContain('latency');
    expect(requests.filter(url => url === '/api/services/orders%23blue')).toHaveLength(1);
  } finally {
    act(() => root.unmount());
    client.clear();
    vi.unstubAllGlobals();
  }
});
