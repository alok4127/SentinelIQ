import { createContext, useContext, useEffect, type PropsWithChildren } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, type Capability } from '../services/api';


export const AccessContext = createContext<readonly Capability[]>([]);
export function usePermission(capability: Capability) {
  return useContext(AccessContext).includes(capability);
}

export function AccessProvider({ children }: PropsWithChildren) {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['access'], queryFn: api.getAccess, staleTime: 60000, refetchInterval: state => state.state.status === 'error' ? 15000 : 30000 });
  const denied = query.error instanceof ApiError && [401, 403].includes(query.error.status);
  useEffect(() => {
    if (denied) {
      client.removeQueries({ predicate: entry => entry.queryKey[0] !== 'access' });
      client.getMutationCache().clear();
    }
  }, [client, denied]);
  if (denied) {
    return <section role="alert" className="p-4 text-text-primary">
      Dashboard access was denied. Check the client certificate and its READ grant.
      <button className="ml-2 underline" onClick={() => void query.refetch()}>Retry</button>
    </section>;
  }
  const permissions = query.isError ? [] : query.data?.permissions ?? [];
  return <AccessContext.Provider value={permissions}>
    {query.isError && <div role="alert" className="border-b border-border bg-raised px-4 py-2 text-sm text-text-secondary">
      Could not load your access permissions. <button className="text-accent-primary underline" onClick={() => void query.refetch()}>Retry</button>
    </div>}
    {children}
  </AccessContext.Provider>;
}

export function OperationsPage({ children }: PropsWithChildren) {
  return usePermission('OPERATE') ? <>{children}</> :
    <p role="status" className="p-4 text-text-muted">This page requires operations access.</p>;
}
