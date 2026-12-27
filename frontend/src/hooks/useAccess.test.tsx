// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { AccessProvider, OperationsPage, usePermission } from './useAccess';

function ConsoleProbe() {
  const allowed = usePermission('INVESTIGATE');
  return <main>Console{allowed && <button>Investigate</button>}<OperationsPage>Operations</OperationsPage></main>;
}

let cleanup: (() => void) | undefined;
afterEach(() => { cleanup?.(); vi.unstubAllGlobals(); });
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 25)); });
async function mount(reply: () => Response) {
  vi.stubGlobal('fetch', async () => reply());
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const el = document.createElement('div');
  const root = createRoot(el);
  cleanup = () => { act(() => root.unmount()); client.clear(); };
  await act(async () => root.render(<QueryClientProvider client={client}><AccessProvider><ConsoleProbe /></AccessProvider></QueryClientProvider>));
  await settle();
  return { el, client };
}

it('denies mutation controls on malformed permissions and recovers when the verified role is available', async () => {
  let policy: unknown = { content: [] };
  const { el } = await mount(() => Response.json(policy));
  expect(el.textContent).toContain('Console');
  expect(el.textContent).toContain('Could not load your access permissions');
  expect(el.textContent).not.toContain('Investigate');
  policy = { mode: 'certificate', subject: 'oncall', permissions: ['READ', 'INVESTIGATE'] };
  act(() => el.querySelector<HTMLButtonElement>('[role=alert] button')!.click()); await settle();
  expect(el.textContent).toContain('Investigate');
  expect(el.textContent).toContain('requires operations access');
  expect(el.querySelector('[role=alert]')).toBeNull();
});

it('removes console contents after the server revokes read access', async () => {
  let allowed = true;
  const { el, client } = await mount(() => allowed
    ? Response.json({ mode: 'certificate', subject: 'operator', permissions: ['READ', 'OPERATE'] })
    : Response.json({ message: 'Access denied' }, { status: 403 }));
  expect(el.textContent).toContain('Operations');
  allowed = false;
  await act(async () => { await client.invalidateQueries({ queryKey: ['access'] }); }); await settle();
  expect(el.querySelector('main')).toBeNull();
  expect(el.textContent).toContain('Dashboard access was denied');
});
it('drops elevated controls on downgrade and rejects a grant without READ', async () => {
  let permissions = ['READ', 'OPERATE', 'INVESTIGATE'];
  const { el, client } = await mount(() => Response.json({ mode: 'certificate', subject: 'oncall', permissions }));
  expect(el.textContent).toContain('Operations');
  expect(el.querySelector('main button')).not.toBeNull();
  for (const next of [['READ'], ['OPERATE', 'INVESTIGATE']]) {
    permissions = next;
    await act(async () => { await client.invalidateQueries({ queryKey: ['access'] }); });
    await settle();
    expect(el.textContent).not.toContain('Operations');
    expect(el.querySelector('main button')).toBeNull();
  }
  expect(el.textContent).toContain('Could not load your access permissions');
});
