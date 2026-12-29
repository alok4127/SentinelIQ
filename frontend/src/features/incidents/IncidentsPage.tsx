import { useFilters, useDebounced } from '../../hooks/useFilters';
import { Signal, incidentName, elapsed } from '../../components/Signals';
import { useLocation } from 'react-router-dom';
import { usePermission } from '../../hooks/useAccess';
import { QueryError } from '../../components/QueryError';
import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../services/api';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';

export const IncidentsPage: React.FC = () => {
  const canInvestigate = usePermission('INVESTIGATE');
  const canResolve = usePermission('RESOLVE');
  const queryClient = useQueryClient();
  const { page, setPage, field, update, serviceFilter, setServiceFilter, severityFilter, setSeverityFilter, searchQuery, setSearchQuery } = useFilters();
  const location = useLocation();
  const statusFilter = field('status');
  const active = statusFilter === 'ACTIVE';
  const service = useDebounced(serviceFilter);
  const search = useDebounced(searchQuery);
  const [paused, setPaused] = useState(false);
  const [sortBy, sortOrder] = (field('sort') || 'startedAt-desc').split('-');
  // Main filtered incidents query
  const { data, isLoading, refetch, isFetching, isError } = useQuery({
    queryKey: ['incidents', statusFilter, severityFilter, service, search, page],
    enabled: !paused,
    queryFn: () =>
      api.getIncidents({
        active, search, status: active ? undefined : statusFilter || undefined,
        severity: severityFilter || undefined,
        service: service || undefined,
        page,
        size: 20,
      }),
    refetchInterval: 12000,
  });

  const counter = (status: string, active = false, severity?: string) => ({
    queryKey: ['incidents', 'stat', status, active, severity],
    queryFn: () => api.getIncidents({ status, active, severity, size: 1 }),
    refetchInterval: 20000, enabled: !paused,
  });
  const counts = [
    useQuery(counter('', true)), useQuery(counter('', true, 'CRITICAL')),
    useQuery(counter('ACKNOWLEDGED')), useQuery(counter('RESOLVED')),
  ];

  // Quick action mutations
  const ackMutation = useMutation({
    mutationFn: (id: string) => api.acknowledgeIncident(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
    },
  });

  const resolveMutation = useMutation({
    mutationFn: (id: string) => api.resolveIncident(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
    },
  });

  const rawIncidents = data?.content || [];
  const totalPages = data?.totalPages || 0;

  const sorted = useMemo(() => {
    const list = [...rawIncidents];
    if (active && !field('sort')) return list;
    list.sort((a, b) => {
      if (sortBy === 'startedAt') {
        const tA = new Date(a.startedAt).getTime();
        const tB = new Date(b.startedAt).getTime();
        return sortOrder === 'asc' ? tA - tB : tB - tA;
      }
      if (sortBy === 'severity') {
        const score = (s: string) => (s === 'CRITICAL' ? 4 : s === 'ERROR' ? 3 : s === 'WARN' ? 2 : 1);
        return sortOrder === 'asc' ? score(a.severity) - score(b.severity) : score(b.severity) - score(a.severity);
      }
      if (sortBy === 'status') {
        return sortOrder === 'asc' ? a.status.localeCompare(b.status) : b.status.localeCompare(a.status);
      }
      return 0;
    });

    return list;
  }, [rawIncidents, active, location.search, sortBy, sortOrder]);

  if (isError && !data) return <QueryError resource="incidents" retry={() => void refetch()} />;
  return <section className="queue">
    <div className="operations-heading">
      <h1>Incident queue</h1>
      <div className="inspection-tools">
        <button className="console-link" disabled={!data} aria-pressed={paused} onClick={() => setPaused(!paused)}>{paused ? 'Resume updates' : 'Pause updates'}</button>
        <button className="console-icon-button" aria-label="Refresh queue" disabled={paused || isFetching} onClick={() => void refetch()}><RefreshCw size={15}/></button>
      </div>
    </div>
    <div className="queue-stats">{['Active', 'Active critical', 'Acknowledged', 'Resolved'].map((label,i) =>
      <span key={label}>{label} <b>{counts[i].isError ? '—' : counts[i].data?.totalElements ?? '—'}</b></span>)}</div>
    <fieldset className="queue-filters" disabled={paused}>
      <input type="search" aria-label="Search incidents" placeholder="Search title, summary, ID or service" value={searchQuery} onChange={e => setSearchQuery(e.target.value)}/>
      <input aria-label="Service filter" placeholder="Exact service" value={serviceFilter} onChange={e => setServiceFilter(e.target.value)}/>
      <select aria-label="Status filter" value={statusFilter} onChange={e => update('status', e.target.value)}>
        <option value="">All statuses</option><option value="ACTIVE">Unresolved</option>
        {['OPEN','ACKNOWLEDGED','INVESTIGATING','RESOLVED'].map(v => <option key={v}>{v}</option>)}
      </select>
      <select aria-label="Severity filter" value={severityFilter} onChange={e => setSeverityFilter(e.target.value)}>
        <option value="">All severities</option>
        {['CRITICAL','ERROR','WARN','INFO'].map(v => <option key={v}>{v}</option>)}
      </select>
      <select aria-label="Sort current page" value={field('sort')} onChange={e => update('sort',e.target.value)}>
        <option value="">{active ? 'Priority first' : 'Newest first'}</option>
        <option value="startedAt-asc">Oldest on page</option>
        <option value="startedAt-desc">Newest on page</option>
        <option value="severity-desc">Severity ↓ on page</option>
        <option value="severity-asc">Severity ↑ on page</option>
        <option value="status-asc">Status A–Z on page</option>
        <option value="status-desc">Status Z–A on page</option>
      </select>
    </fieldset>
    {isError && <p className="text-warning" role="status">Refresh failed. Showing the last available data.</p>}
    {(ackMutation.isError || resolveMutation.isError) && <p role="alert">Update failed. Refresh the incident and retry.</p>}
    {isLoading ? <p role="status">Loading incidents…</p> : !sorted.length ? <div className="py-5 border-t border-border">
      {paused ? <p>Resume updates to load the incident queue.</p> :
        (statusFilter || active || serviceFilter || severityFilter || searchQuery || page > 0) ?
          <p>No incidents match these filters. <Link className="console-link underline" to="/incidents">Clear filters</Link></p> :
          <p>No incidents recorded. <Link className="console-link underline" to="/services">Review service health</Link></p>}
    </div> :
      <div className="triage">{sorted.map(inc => <article key={inc.id} className="queue-row">
        <div className="priority-label"><Signal meter value={inc.severity}/><Signal value={inc.status}/></div>
        <div>
          <Link className="priority-title" state={{ queue: location.search }} to={'/incidents/' + encodeURIComponent(inc.id)}>{incidentName(inc.title)}</Link>
          <div className="affected">{inc.affectedServices.map(name => <Link key={name} to={'/services/' + encodeURIComponent(name)}>{name}</Link>)}</div>
          <details><summary>{inc.id}, {inc.evidenceCount ?? '—'} {inc.evidenceCount === 1 ? 'signal' : 'signals'}</summary>{inc.title}<p>{inc.summary}</p></details>
        </div>
        <div className="priority-time">
          <strong>{inc.status === 'RESOLVED' ? 'Started' : elapsed(inc.startedAt) + ' unresolved'}</strong>
          <time dateTime={inc.startedAt}>{new Date(inc.startedAt).toLocaleString()}</time>
        </div>
        <div className="inspection-tools">
          {canInvestigate && inc.status === 'OPEN' && <button disabled={paused || ackMutation.isPending || resolveMutation.isPending} onClick={() => ackMutation.mutate(inc.id)}>Acknowledge</button>}
          {canResolve && inc.status !== 'RESOLVED' && <button disabled={paused || ackMutation.isPending || resolveMutation.isPending} onClick={() => resolveMutation.mutate(inc.id)}>Resolve</button>}
          <Link className="console-link" state={{ queue: location.search }} to={'/incidents/' + encodeURIComponent(inc.id)}>Inspect</Link>
        </div>
      </article>)}</div>}
    {(page > 0 || totalPages > 1) && <div className="inspection-tools">
      <button disabled={paused || !page} onClick={() => setPage(n => n - 1)}>Previous</button>
      Page {page + 1} of {totalPages}
      <button disabled={paused || page + 1 >= totalPages} onClick={() => setPage(n => n + 1)}>Next</button>
    </div>}
  </section>;
};
