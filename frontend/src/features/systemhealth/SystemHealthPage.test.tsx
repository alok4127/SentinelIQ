// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { SystemHealthPage } from './SystemHealthPage';

it('shows loading, reports the failed request, and retries to display measured backlog', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  let reject!: (reason: Error) => void;
  const request = vi.fn().mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail; }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ metrics: { outboxPending: 3, outboxPendingRetried: 1 } })));
  vi.stubGlobal('fetch', request);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () => root.render(<QueryClientProvider client={client}><SystemHealthPage /></QueryClientProvider>));
    expect(container.textContent).toContain('Polling');
    await act(async () => { reject(new Error('unavailable')); await new Promise(done => setTimeout(done, 10)); });
    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Could not load system health');
    await act(async () => { alert!.querySelector('button')!.click(); await new Promise(done => setTimeout(done, 10)); });
    expect(request).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain('Pending: 3');
    expect(container.textContent).toContain('awaiting completion: 1');
  } finally {
    act(() => root.unmount());
    client.clear();
    vi.unstubAllGlobals();
  }
});
