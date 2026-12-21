// @vitest-environment jsdom
import { StrictMode, act, ReactNode } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { MemoryRouter } from 'react-router-dom';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { RealtimeStreamProvider, useRealtimeStream } from './useRealtimeStream';

class TestSource extends EventTarget {
  static instances: TestSource[] = [];
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  close = vi.fn();
  addEventListener = vi.fn(super.addEventListener);
  removeEventListener = vi.fn(super.removeEventListener);
  constructor(readonly url: string) {
    super();
    TestSource.instances.push(this);
  }
  send(type: string, payload: unknown, id = 'i1') {
    this.dispatchEvent(new MessageEvent(type, {
      data: JSON.stringify({ type, eventId: id, timestamp: '2026-01-01T00:00:00Z', payload }),
    }));
  }
}

let root: Root | undefined;
let container: HTMLDivElement;
let client: QueryClient;
let state: ReturnType<typeof useRealtimeStream>;
const latest = () => TestSource.instances[TestSource.instances.length - 1];
function Probe() {
  state = useRealtimeStream();
  return null;
}
async function mount(tree?: ReactNode) {
  await act(async () => {
    root = createRoot(container);
    root.render(<StrictMode>{tree ?? <QueryClientProvider client={client}>
      <RealtimeStreamProvider><Probe /></RealtimeStreamProvider>
    </QueryClientProvider>}</StrictMode>);
  });
}
async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}
function unmount() {
  act(() => root?.unmount());
  root = undefined;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('EventSource', TestSource);
  TestSource.instances = [];
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  container = document.createElement('div');
  document.body.appendChild(container);
});
afterEach(() => {
  unmount();
  container.remove();
  client.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('application SSE', () => {
  it('reconnects a silent stream and clears the reconnecting flag', async () => {
    await mount();
    act(() => latest().onopen?.());
    await advance(45001);
    expect(state.status).toBe('DISCONNECTED');
    await advance(1000);
    expect(state.reconnecting).toBe(true);
    act(() => latest().onopen?.());
    expect(state.reconnecting).toBe(false);
    expect(state.status).toBe('CONNECTED');
  });
  it('extends the timeout when a heartbeat arrives', async () => {
    await mount();
    act(() => latest().onopen?.());
    await advance(30000);
    act(() => latest().send('HEARTBEAT', { heartbeat: true }));
    await advance(20000);
    expect(state.status).toBe('CONNECTED');
    expect(TestSource.instances).toHaveLength(1);
  });
  it('keeps real runtime readings visible through an analytics outage and resumes without a second stream', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
    let offline = true;
    vi.stubGlobal('fetch', async (url: string) => {
      if (offline && url.startsWith('/api/analytics')) return new Response('', { status: 500 });
      if (url.includes('eventType=runtime_sample')) return Response.json({
        content: [{source: 'external', service:'sentineliq-backend',eventType:'runtime_sample',
          occurredAt:new Date().toISOString(),attributes:{latencyMs:999}},
          {source:'runtime-probe', service:'sentineliq-backend',eventType:'runtime_sample', attributes: { latencyMs: 1.42, heapUsedMiB: 97 }, occurredAt: new Date().toISOString() }],
      });
      return Response.json(url === '/api/services' ? [] : { content: [] });
    });
    await mount(<MemoryRouter><QueryClientProvider client={client}><RealtimeStreamProvider>
      <DashboardPage />
    </RealtimeStreamProvider></QueryClientProvider></MemoryRouter>);
    await advance(20);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Could not load analytics');
    expect(container.textContent).toContain('1.42 ms');
    expect(container.textContent).not.toContain('999 ms');
    expect(container.textContent).toContain('97 MiB');
    expect(container.textContent).toContain('0 active incidents');
    offline = false;
    act(() => container.querySelector<HTMLButtonElement>('[role="alert"] button')!.click());
    await advance(20);
    expect(container.textContent).toContain('Operations overview');
    expect(container.textContent).not.toContain('Could not load analytics');
    expect(container.querySelector('a[href="/simulator"]')).toBeNull();
    expect(TestSource.instances).toHaveLength(1);
  });

  it('distinguishes absent, delayed and unavailable runtime telemetry', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
    let samples: { attributes: { latencyMs: number }; occurredAt: string }[] = [];
    let offline = false;
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.includes('eventType=runtime_sample')) {
        return offline ? new Response('{}', { status: 503 }) : Response.json({ content: samples.map(sample => ({
          source:'runtime-probe', service:'sentineliq-backend', eventType:'runtime_sample', ...sample,
        })) });
      }
      return Response.json(url === '/api/services' ? [] : { content: [] });
    });
    await mount(<MemoryRouter><QueryClientProvider client={client}><RealtimeStreamProvider>
      <DashboardPage />
    </RealtimeStreamProvider></QueryClientProvider></MemoryRouter>);
    await advance(10);
    const panel = container.querySelector('[aria-labelledby="runtime-title"]')!;
    expect(panel.textContent).toContain('Waiting for the first runtime sample.');
    async function refresh() {
      await act(async () => { await client.invalidateQueries({ queryKey: ['events', 'runtime-sample'] }); });
      await advance(10);
    }
    samples = [{ attributes: { latencyMs: 2.41 }, occurredAt: new Date(Date.now() - 40000).toISOString() }];
    await refresh();
    expect(panel.textContent).toContain('No new sample in 30 seconds.');
    offline = true;
    await refresh();
    expect(panel.textContent).toContain('Showing the last available runtime readings.');
    expect(panel.textContent).toContain('2.41 ms');
    offline = false;
    samples = [{ attributes: { latencyMs: 1.2 }, occurredAt: new Date().toISOString() }];
    await refresh();
    expect(panel.textContent).toContain('1.2 ms');
    expect(panel.textContent).not.toContain('No new sample');
    expect(panel.textContent).not.toContain('Refresh failed');
  });

  it('keeps dashboard feeds independent on failure and retains the last incidents during refresh', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
    let offline = true;
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.startsWith('/api/incidents?')) {
        if (offline) return new Response('{}', { status: 503 });
        return Response.json({ totalElements: 1, content: [{ id: 'previous', status: 'OPEN', severity: 'ERROR',
          title: 'Checkout latency', startedAt: '2026-01-01T00:00:00Z', affectedServices: [] }] });
      }
      if (url === '/api/services') return Response.json([{ id: 'blue', name: 'orders#blue', healthStatus: 'HEALTHY' }]);
      return Response.json({ content: [] });
    });
    await mount(<MemoryRouter><QueryClientProvider client={client}><RealtimeStreamProvider>
      <DashboardPage />
    </RealtimeStreamProvider></QueryClientProvider></MemoryRouter>);
    await advance(10);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Could not load active incidents');
    expect(container.textContent).not.toContain('0 active incidents');
    expect(container.textContent).toContain('No recent anomalies.');
    expect(container.querySelector('a[href="/services/orders%23blue"]')).toBeTruthy();
    offline = false;
    act(() => container.querySelector<HTMLButtonElement>('[role="alert"] button')!.click());
    await advance(10);
    expect(container.textContent).toContain('1 active incident');
    expect(container.textContent).toContain('Open');
    expect(container.textContent).toContain('Checkout latency');
    offline = true;
    await act(async () => { await client.invalidateQueries({ queryKey: ['incidents', 'priority'] }); });
    await advance(10);
    expect(container.textContent).toContain('Showing the last available active incidents.');
    expect(container.textContent).toContain('Checkout latency');
    expect(TestSource.instances).toHaveLength(1);
  });

  it('shares one Strict Mode connection between the real Header and Dashboard across navigation', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
    vi.stubGlobal('fetch', async (url: string) => ({
      ok: true, json: async () => url === '/api/access' ? { mode: 'certificate', subject: 'reader', permissions: ['READ'] }
        : url === '/api/services' ? [] : { content: [] },
    }));
    window.history.replaceState({}, '', '/dashboard');
    await mount(<App />);
    await advance(10);
    expect(TestSource.instances.map(s => s.url)).toEqual(['/api/stream']);
    const windowButtons = () => [...container.querySelectorAll<HTMLButtonElement>('[aria-label="Dashboard time window"] button')];
    expect(windowButtons().filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.textContent)).toEqual(['1h']);
    act(() => windowButtons().find(button => button.textContent === '15m')!.click());
    await advance(10);
    expect(windowButtons().filter(button => button.getAttribute('aria-pressed') === 'true').map(button => button.textContent)).toEqual(['15m']);
    const stream = latest();
    expect(new Set(stream.addEventListener.mock.calls.map(([type]) => type)).size).toBe(11);
    expect(stream.addEventListener).toHaveBeenCalledTimes(11);
    act(() => stream.onopen?.());
    expect(container.querySelector('header')?.textContent).toContain('Connected');
    expect(container.querySelector('main')?.textContent).toContain('Stream connected');
    expect(container.querySelector('main')?.textContent).toContain('No latency samples');
    act(() => {
      window.history.pushState({}, '', '/settings');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(container.querySelector('main')?.textContent).not.toContain('Stream connected');
    act(() => {
      window.history.pushState({}, '', '/dashboard');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(container.querySelector('main')?.textContent).toContain('Stream connected');
    expect(TestSource.instances).toHaveLength(1);
    act(() => stream.onerror?.());
    expect(container.querySelector('header')?.textContent).toContain('Disconnected');
    expect(container.querySelector('main')?.textContent).toContain('Stream disconnected');
  });

  it('removes each listener, closes the stream and cancels pending refresh and retry on unmount', async () => {
    await mount();
    const stream = latest();
    const refresh = vi.spyOn(client, 'invalidateQueries');
    act(() => stream.send('ANOMALY_DETECTED', { service: 'api' }));
    act(() => stream.onerror?.());
    unmount();
    await advance(20000);
    expect(stream.removeEventListener.mock.calls).toEqual(stream.addEventListener.mock.calls);
    expect(stream.close).toHaveBeenCalledTimes(1);
    expect(stream.onerror).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
    expect(TestSource.instances).toHaveLength(1);
  });

  it('closes a healthy connection on unmount', async () => {
    await mount();
    const stream = latest();
    act(() => stream.onopen?.());
    unmount();
    expect(stream.close).toHaveBeenCalledOnce();
    expect(stream.removeEventListener.mock.calls).toEqual(stream.addEventListener.mock.calls);
  });

  it('backs off from 1s to 16s, caps the delay and resets after open', async () => {
    await mount();
    for (const delay of [1000, 2000, 4000, 8000, 16000, 16000, 1000]) {
      const previous = latest();
      act(() => previous.onerror?.());
      expect(state.status).toBe('DISCONNECTED');
      await advance(delay - 1);
      expect(latest()).toBe(previous);
      await advance(1);
      expect(latest()).not.toBe(previous);
      expect(state.status).toBe('CONNECTING');
      if (TestSource.instances.length === 7) {
        act(() => latest().onopen?.());
        expect(state.status).toBe('CONNECTED');
      }
    }
  });

  it('parses the greeting and heartbeat, skips malformed frames and retains distinct incident update identities', async () => {
    await mount();
    const stream = latest();
    act(() => {
      stream.dispatchEvent(new MessageEvent('CONNECTED', { data: '{"status":"CONNECTED"}' }));
      stream.send('HEARTBEAT', { heartbeat: true });
      for (const data of ['{', 'null', '[]', '{}', '{"type":"INCIDENT_CREATED","eventId":"i1","payload":null}']) {
        stream.dispatchEvent(new MessageEvent('INCIDENT_CREATED', { data }));
      }
    });
    expect(state.lastEventAt).toBeTruthy();
    expect(state.recentEvents).toEqual([]);
    const types = ['INCIDENT_CREATED', 'INCIDENT_UPDATED', 'INCIDENT_ACKNOWLEDGED', 'INCIDENT_INVESTIGATING',
      'INCIDENT_RESOLVED', 'INCIDENT_REOPENED', 'INCIDENT_UPDATED'];
    act(() => types.forEach(type => stream.send(type, { title: 'Gateway' })));
    expect(state.recentEvents.map(m => m.type)).toEqual([...types].reverse());
    expect(new Set(state.recentEvents.map(m => m.messageId)).size).toBe(types.length);
    expect(state.recentEvents.every(m => m.eventId === 'i1' && m.payload.title === 'Gateway')).toBe(true);
    expect(state.recentEvents[0].timestamp).toBe('2026-01-01T00:00:00Z');
  });

  it('refreshes active data during a prolonged outage and stops fallback polling after reconnect', async () => {
    const read = vi.fn(async () => 'updated');
    client.setQueryData(['events'], 'cached');
    const stop = new QueryObserver(client, { queryKey: ['events'], queryFn: read }).subscribe(() => {});
    try {
      await mount();
      act(() => latest().onerror?.());
      await advance(10000);
      expect(read).toHaveBeenCalledTimes(1);
      act(() => latest().onopen?.());
      await advance(600);
      expect(read).toHaveBeenCalledTimes(2);
      await advance(20000);
      expect(read).toHaveBeenCalledTimes(2);
    } finally { stop(); }
  });

  it('refreshes paged evidence and audit history on a note update while sharing the application stream', async () => {
    const displayed = ['incident', 'i1', 2, 1];
    const unrelated = ['incident', 'i2', 2, 1];
    client.setQueryData(displayed, 'cached');
    client.setQueryData(unrelated, 'cached');
    await mount();
    const source = latest();
    act(() => source.send('INCIDENT_UPDATED', { affectedServices: ['api'] }));
    await advance(600);
    expect(client.getQueryState(displayed)?.isInvalidated).toBe(true);
    expect(client.getQueryState(unrelated)?.isInvalidated).toBe(false);
    expect(latest()).toBe(source);
  });

  const keys = [['incident', 'i1'], ['incident', 'i2'], ['service', 'api'], ['service', 'other'],
    ['incidents', 'recent'], ['services'], ['anomalies', 'recent'], ['events', 0], ['analytics', '1h'], ['simulator-status']];
  it.each([
    ['ANOMALY_DETECTED', { service: 'api' }, [2, 5, 6, 8]],
    ['INCIDENT_UPDATED', { affectedServices: '["api"]' }, [0, 2, 4, 5, 8]],
    ['INCIDENT_RESOLVED', { affectedServices: ['api'] }, [0, 2, 4, 5, 8]],
  ] as const)('coalesces %s bursts and invalidates matching cached queries', async (type, payload, indices) => {
    keys.forEach(key => client.setQueryData(key, 'fresh'));
    const spy = vi.spyOn(client, 'invalidateQueries');
    await mount();
    act(() => { for (let i = 0; i < 100; i++) latest().send(type, payload); });
    expect(state.recentEvents).toHaveLength(50);
    await advance(599);
    expect(spy).not.toHaveBeenCalled();
    await advance(1);
    expect(spy).toHaveBeenCalledOnce();
    expect(keys.flatMap((key, i) => client.getQueryState(key)?.isInvalidated ? [i] : [])).toEqual(indices);
  });

  it('refreshes chart and event queries after normalization without duplicating the ingestion feed', async () => {
    keys.forEach(key => client.setQueryData(key, 'fresh'));
    const spy = vi.spyOn(client, 'invalidateQueries');
    await mount();
    act(() => latest().send('EVENT_INGESTED', { service: 'api' }, 'event-42'));
    await advance(2500);
    expect(spy).not.toHaveBeenCalled();
    act(() => {
      for (let i = 0; i < 100; i++) latest().send('EVENT_NORMALIZED', { service: 'api' }, 'event-42');
    });
    await advance(2499);
    expect(spy).not.toHaveBeenCalled();
    await advance(1);
    expect(spy).toHaveBeenCalledOnce();
    expect(state.recentEvents.map(event => event.type)).toEqual(['EVENT_INGESTED']);
    expect(keys.flatMap((key, i) => client.getQueryState(key)?.isInvalidated ? [i] : [])).toEqual([2, 5, 7, 8]);
  });

  it('refetches active lists and details after reconnect while inactive queries stay stale', async () => {
    const reads = keys.map(() => vi.fn(async () => 'synchronized'));
    const unsubscribe = keys.map((key, i) => {
      client.setQueryData(key, 'initial');
      return new QueryObserver(client, { queryKey: key, queryFn: reads[i] }).subscribe(() => {});
    });
    client.setQueryData(['events', 'inactive'], 'initial');
    try {
      await mount();
      act(() => latest().onopen?.());
      await advance(600);
      expect(reads.every(read => read.mock.calls.length === 0)).toBe(true);
      act(() => latest().onerror?.());
      await advance(1000);
      act(() => latest().onopen?.());
      await advance(600);
      expect(reads.map(read => read.mock.calls.length)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1, 0]);
      expect(client.getQueryState(['events', 'inactive'])?.isInvalidated).toBe(true);
      expect(client.getQueryData(['incident', 'i1'])).toBe('synchronized');
    } finally {
      unsubscribe.forEach(stop => stop());
    }
  });
});
