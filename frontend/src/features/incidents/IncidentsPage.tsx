import { usePermission } from '../../hooks/useAccess';
import { QueryError } from '../../components/QueryError';
import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../services/api';
import { Link } from 'react-router-dom';
import {
  Filter,
  ArrowRight,
  Layers,
  Search,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ArrowUpDown,
  RefreshCw,
} from 'lucide-react';
import { Incident } from '../../types';

export const IncidentsPage: React.FC = () => {
  const canInvestigate = usePermission('INVESTIGATE');
  const canResolve = usePermission('RESOLVE');
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [severityFilter, setSeverityFilter] = useState<string>('');
  const [serviceFilter, setServiceFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<'startedAt' | 'severity' | 'status'>('startedAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState<number>(0);

  // Main filtered incidents query
  const { data, isLoading, refetch, isFetching, isError } = useQuery({
    queryKey: ['incidents', statusFilter, severityFilter, serviceFilter, page],
    queryFn: () =>
      api.getIncidents({
        status: statusFilter || undefined,
        severity: severityFilter || undefined,
        service: serviceFilter || undefined,
        page,
        size: 20,
      }),
    refetchInterval: 4000,
  });

  // Overview metric queries (Phase 4.2: Active, Critical, Acknowledged, Resolved)
  const { data: openData } = useQuery({
    queryKey: ['incidents', 'stat', 'OPEN'],
    queryFn: () => api.getIncidents({ status: 'OPEN', size: 1 }),
    refetchInterval: 6000,
  });

  const { data: investigatingData } = useQuery({
    queryKey: ['incidents', 'stat', 'INVESTIGATING'],
    queryFn: () => api.getIncidents({ status: 'INVESTIGATING', size: 1 }),
    refetchInterval: 6000,
  });

  const { data: ackData } = useQuery({
    queryKey: ['incidents', 'stat', 'ACKNOWLEDGED'],
    queryFn: () => api.getIncidents({ status: 'ACKNOWLEDGED', size: 1 }),
    refetchInterval: 6000,
  });

  const { data: resolvedData } = useQuery({
    queryKey: ['incidents', 'stat', 'RESOLVED'],
    queryFn: () => api.getIncidents({ status: 'RESOLVED', size: 1 }),
    refetchInterval: 6000,
  });

  const { data: criticalData } = useQuery({
    queryKey: ['incidents', 'stat', 'CRITICAL'],
    queryFn: () => api.getIncidents({ severity: 'CRITICAL', size: 1 }),
    refetchInterval: 6000,
  });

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

  // Client-side search and sorting on the current page records
  const filteredAndSortedIncidents = useMemo(() => {
    let list = [...rawIncidents];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (i) =>
          i.id.toLowerCase().includes(q) ||
          i.title.toLowerCase().includes(q) ||
          i.summary.toLowerCase().includes(q) ||
          i.affectedServices.some((s) => s.toLowerCase().includes(q))
      );
    }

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
  }, [rawIncidents, searchQuery, sortBy, sortOrder]);

  const toggleSort = (col: 'startedAt' | 'severity' | 'status') => {
    if (sortBy === col) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortOrder('desc');
    }
  };

  const activeCount = openData && ackData && investigatingData
    ? openData.totalElements + ackData.totalElements + investigatingData.totalElements : '—';
  const criticalCount = criticalData?.totalElements ?? '—';
  const acknowledgedCount = ackData?.totalElements ?? '—';
  const resolvedCount = resolvedData?.totalElements ?? '—';

  if (isError && !data) return <QueryError resource="incidents" retry={() => void refetch()} />;
  return (
    <div className="space-y-6">
      {isError && <p role="status" className="text-sm text-warning">Refresh failed. Showing the last available data.</p>}
      {/* Page Title & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-text-primary tracking-tight">Incident Intelligence Console</h1>
          <p className="text-xs text-text-muted mt-0.5">
            Correlated multi-service incidents detected across the distributed telemetry stream
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="px-3 py-1.5 rounded-lg border border-border bg-surface hover:bg-raised text-xs font-mono text-text-muted hover:text-text-primary flex items-center gap-1.5 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Incident Overview Cards (Phase 4.2: Active, Critical, Acknowledged, Resolved) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 font-mono">
        {/* Active Incidents */}
        <div className="p-4 rounded-xl bg-surface border border-border card-hover">
          <div className="flex items-center justify-between text-text-muted mb-1 text-xs">
            <span className="uppercase text-[10px] tracking-wider">Active Incidents</span>
            <ShieldAlert className="w-4 h-4 text-warning" />
          </div>
          <div className="text-2xl font-bold text-warning">{activeCount}</div>
          <span className="text-[10px] text-text-muted">Awaiting full resolution</span>
        </div>

        {/* Critical Incidents */}
        <div className="p-4 rounded-xl bg-surface border border-border card-hover">
          <div className="flex items-center justify-between text-text-muted mb-1 text-xs">
            <span className="uppercase text-[10px] tracking-wider">Critical Severity</span>
            <AlertTriangle className="w-4 h-4 text-critical" />
          </div>
          <div className="text-2xl font-bold text-critical">{criticalCount}</div>
          <span className="text-[10px] text-text-muted">High blast-radius outages</span>
        </div>

        {/* Acknowledged Incidents */}
        <div className="p-4 rounded-xl bg-surface border border-border card-hover">
          <div className="flex items-center justify-between text-text-muted mb-1 text-xs">
            <span className="uppercase text-[10px] tracking-wider">Acknowledged</span>
            <Clock className="w-4 h-4 text-accent-secondary" />
          </div>
          <div className="text-2xl font-bold text-accent-secondary">{acknowledgedCount}</div>
          <span className="text-[10px] text-text-muted">Claimed by on-call responder</span>
        </div>

        {/* Resolved Incidents */}
        <div className="p-4 rounded-xl bg-surface border border-border card-hover">
          <div className="flex items-center justify-between text-text-muted mb-1 text-xs">
            <span className="uppercase text-[10px] tracking-wider">Resolved</span>
            <CheckCircle2 className="w-4 h-4 text-success" />
          </div>
          <div className="text-2xl font-bold text-success">{resolvedCount}</div>
          <span className="text-[10px] text-text-muted">Archived with audit trail</span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-surface p-3 rounded-xl border border-border">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          {/* Text Search */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-raised text-xs font-mono flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-text-muted" />
            <input
              type="text"
              aria-label="Search this page by title, summary, service" placeholder="Search this page by title, summary, service..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-transparent text-text-primary outline-none text-xs font-mono w-full placeholder:text-text-muted"
            />
          </div>

          {/* Service Filter */}
          <input
            type="text"
            aria-label="Service filter" placeholder="Service filter..."
            value={serviceFilter}
            onChange={(e) => {
              setServiceFilter(e.target.value);
              setPage(0);
            }}
            className="px-3 py-1.5 rounded-lg border border-border bg-raised text-xs font-mono text-text-primary outline-none focus:border-accent-primary w-32 placeholder:text-text-muted"
          />

          {/* Status Filter */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-raised text-xs font-mono">
            <Filter className="w-3.5 h-3.5 text-text-muted" />
            <select aria-label="Status filter" value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(0);
              }}
              className="bg-transparent text-text-primary outline-none cursor-pointer"
            >
              <option value="">All Statuses</option>
              <option value="OPEN">OPEN</option>
              <option value="ACKNOWLEDGED">ACKNOWLEDGED</option>
              <option value="INVESTIGATING">INVESTIGATING</option>
              <option value="RESOLVED">RESOLVED</option>
            </select>
          </div>

          {/* Severity Filter */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-raised text-xs font-mono">
            <select aria-label="Severity filter" value={severityFilter}
              onChange={(e) => {
                setSeverityFilter(e.target.value);
                setPage(0);
              }}
              className="bg-transparent text-text-primary outline-none cursor-pointer"
            >
              <option value="">All Severities</option>
              <option value="CRITICAL">CRITICAL</option>
              <option value="ERROR">ERROR</option>
              <option value="WARN">WARN</option>
              <option value="INFO">INFO</option>
            </select>
          </div>
        </div>

        {/* Sort Controls */}
        <div className="flex items-center gap-2 text-xs font-mono text-text-muted">
          <span>Sort:</span>
          <button
            onClick={() => toggleSort('startedAt')}
            className={`px-2 py-1 rounded-md border flex items-center gap-1 transition-colors ${
              sortBy === 'startedAt' ? 'border-accent-primary text-accent-primary bg-raised' : 'border-border text-text-muted'
            }`}
          >
            Detected {sortBy === 'startedAt' && <ArrowUpDown className="w-3 h-3" />}
          </button>
          <button
            onClick={() => toggleSort('severity')}
            className={`px-2 py-1 rounded-md border flex items-center gap-1 transition-colors ${
              sortBy === 'severity' ? 'border-accent-primary text-accent-primary bg-raised' : 'border-border text-text-muted'
            }`}
          >
            Severity {sortBy === 'severity' && <ArrowUpDown className="w-3 h-3" />}
          </button>
        </div>
      </div>

      {/* Incidents Table */}
      <div className="rounded-xl bg-surface border border-border overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-raised text-text-muted border-b border-border font-mono uppercase text-[10px]">
              <tr>
                <th className="py-3 px-4 font-semibold">Incident ID</th>
                <th
                  onClick={() => toggleSort('severity')}
                  className="py-3 px-4 font-semibold cursor-pointer hover:text-text-primary"
                >
                  <span className="flex items-center gap-1">Severity <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th
                  onClick={() => toggleSort('status')}
                  className="py-3 px-4 font-semibold cursor-pointer hover:text-text-primary"
                >
                  <span className="flex items-center gap-1">Status <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="py-3 px-4 font-semibold">Hypothesis & Summary</th>
                <th className="py-3 px-4 font-semibold">Affected Service</th>
                <th className="py-3 px-4 font-semibold">Evidence</th>
                <th
                  onClick={() => toggleSort('startedAt')}
                  className="py-3 px-4 font-semibold cursor-pointer hover:text-text-primary"
                >
                  <span className="flex items-center gap-1">Detected <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border font-mono">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-text-muted">
                    Loading correlated incident telemetry...
                  </td>
                </tr>
              ) : filteredAndSortedIncidents.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-text-muted">
                    No incidents match current filter criteria.
                  </td>
                </tr>
              ) : (
                filteredAndSortedIncidents.map((inc: Incident) => (
                  <tr key={inc.id} className="hover:bg-raised/50 transition-colors">
                    <td className="py-3 px-4 font-bold text-text-primary">
                      <Link to={`/incidents/${inc.id}`} className="hover:text-accent-primary hover:underline">
                        {inc.id}
                      </Link>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`badge ${
                          inc.severity === 'CRITICAL'
                            ? 'badge-critical'
                            : inc.severity === 'ERROR'
                            ? 'badge-warning'
                            : 'badge-info'
                        }`}
                      >
                        {inc.severity}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`badge ${
                          inc.status === 'OPEN'
                            ? 'badge-critical'
                            : inc.status === 'ACKNOWLEDGED'
                            ? 'badge-warning'
                            : inc.status === 'INVESTIGATING'
                            ? 'badge-info'
                            : 'badge-success'
                        }`}
                      >
                        {inc.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 max-w-sm">
                      <div className="font-semibold text-text-primary text-xs font-sans truncate">{inc.title}</div>
                      <div className="text-[11px] text-text-secondary truncate mt-0.5 font-sans">{inc.summary}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        {inc.affectedServices.map((s) => (
                          <span
                            key={s}
                            className="px-1.5 py-0.5 rounded bg-raised border border-border text-[10px] text-text-secondary"
                          >
                            {s}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-text-muted">
                      <span className="flex items-center gap-1 text-accent-primary font-bold">
                        <Layers className="w-3 h-3" />
                        {inc.evidenceCount ?? 1}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-text-muted whitespace-nowrap text-[11px]">
                      {new Date(inc.startedAt).toLocaleTimeString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {canInvestigate && inc.status === 'OPEN' && (
                          <button
                            onClick={() => ackMutation.mutate(inc.id)}
                            disabled={ackMutation.isPending}
                            title="Acknowledge Incident"
                            className="px-2 py-1 rounded bg-warning/15 text-warning border border-warning/30 hover:bg-warning/25 text-[10px] font-bold"
                          >
                            Ack
                          </button>
                        )}
                        {canResolve && inc.status !== 'RESOLVED' && (
                          <button
                            onClick={() => resolveMutation.mutate(inc.id)}
                            disabled={resolveMutation.isPending}
                            title="Resolve Incident"
                            className="px-2 py-1 rounded bg-success/15 text-success border border-success/30 hover:bg-success/25 text-[10px] font-bold"
                          >
                            Resolve
                          </button>
                        )}
                        <Link
                          to={`/incidents/${inc.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-raised hover:bg-border text-text-primary font-medium text-xs transition-colors"
                        >
                          Dossier <ArrowRight className="w-3 h-3" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {totalPages > 1 && (
          <div className="p-3 border-t border-border flex items-center justify-between text-xs font-mono text-text-muted">
            <span>
              Page {page + 1} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="px-3 py-1 rounded-lg bg-raised border border-border disabled:opacity-40 hover:bg-surface text-text-primary"
              >
                Previous
              </button>
              <button
                disabled={page >= totalPages - 1}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 rounded-lg bg-raised border border-border disabled:opacity-40 hover:bg-surface text-text-primary"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
