import { RecordDrawer } from '../../components/RecordDrawer';
import { measurement, metricName, Signal } from '../../components/Signals';
import { useFilters, useDebounced } from '../../hooks/useFilters';
import { Link } from 'react-router-dom';
import { QueryError } from '../../components/QueryError';
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../services/api';
import { Eye } from 'lucide-react';

export const AnomaliesPage: React.FC = () => {
  const { page, setPage, serviceFilter, setServiceFilter, field, update, severityFilter, setSeverityFilter, searchQuery, setSearchQuery } = useFilters();
  const [paused, setPaused] = useState(false);
  const id = field('id');
  const service = useDebounced(serviceFilter);
  const search = useDebounced(searchQuery);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['anomalies', page, service],
    queryFn: () => api.getAnomalies(page, 20, service),
    enabled: !paused && !id,
    refetchInterval: 8000,
  });

  const anomalies = data?.content || [];
  const totalPages = data?.totalPages || 0;

  if (isError && !data && !id) return <QueryError resource="anomalies" retry={() => void refetch()} />;
  return (
    <div className="space-y-6">
      {isError && <p role="status" className="text-sm text-warning">Refresh failed. Showing the last available data.</p>}
      {/* Title */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-text-primary tracking-tight">Anomaly explorer</h1>
          <p className="text-xs text-text-muted mt-0.5">
            Compare observed values with detector baselines
          </p>
        </div>

        <input disabled={paused} value={serviceFilter} onChange={e => setServiceFilter(e.target.value)} aria-label="Service filter"
          className="bg-surface p-2 rounded border border-border text-sm" placeholder="Service name"/>
      </div>

      {/* Anomalies Table */}
      <div className="inspection-tools">
        <button className="console-link" aria-pressed={paused} disabled={!data} onClick={() => setPaused(!paused)}>{paused ? 'Resume updates' : 'Pause updates'}</button>
        <span>{paused ? 'Paused · resume to apply filters' : 'Newest first'} · {data?.totalElements ?? '—'} records</span>
      </div>
      <div className="rounded-xl bg-surface border border-border overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="record-table anomaly-table w-full text-left text-xs font-mono">
            <thead className="bg-raised text-text-muted border-b border-border uppercase text-[10px]">
              <tr>
                <th className="py-3 px-4 font-semibold">Anomaly ID</th>
                <th className="py-3 px-4 font-semibold">Microservice</th>
                <th className="py-3 px-4 font-semibold">Metric</th>
                <th className="py-3 px-4 font-semibold">Observed Value</th>
                <th className="py-3 px-4 font-semibold">Baseline Mean</th>
                <th className="py-3 px-4 font-semibold">Z-Score Deviation</th>
                <th className="py-3 px-4 font-semibold">Detection Window</th>
                <th className="py-3 px-4 font-semibold text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-text-muted">
                    Loading anomaly detections...
                  </td>
                </tr>
              ) : anomalies.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-text-muted">
                    No recorded anomalies match this view.
                  </td>
                </tr>
              ) : (
                anomalies.map((a) => (
                  <tr key={a.id} className="hover:bg-raised/50 transition-colors">
                    <td className="py-3 px-4 text-text-primary font-bold">{a.id}</td>
                    <td className="py-3 px-4 font-bold text-accent-secondary"><Link className="underline" to={'/services/' + encodeURIComponent(a.service)}>{a.service}</Link></td>
                    <td className="py-3 px-4 text-text-muted">{metricName(a.metric)}</td>
                    <td className="py-3 px-4 text-critical font-bold">{measurement(a.metric,a.observed)}</td>
                    <td className="py-3 px-4 text-text-muted">{measurement(a.metric,a.baseline)}</td>
                    <td className="py-3 px-4">
                      <span className="badge badge-warning">
                        {a.score}σ
                      </span>
                    </td>
                    <td className="py-3 px-4 text-text-muted whitespace-nowrap text-[11px]">
                      {new Date(a.windowStart).toLocaleString()} – {new Date(a.windowEnd).toLocaleTimeString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => update('id', a.id)}
                        className="px-2.5 py-1 rounded-lg bg-raised hover:bg-border text-text-primary transition-colors inline-flex items-center gap-1 text-[11px]"
                      >
                        <Eye className="w-3 h-3" /> Inspect
                      </button>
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
                disabled={paused || page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="px-3 py-1 rounded-lg bg-raised border border-border disabled:opacity-40 hover:bg-surface text-text-primary"
              >
                Previous
              </button>
              <button
                disabled={paused || page >= totalPages - 1}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 rounded-lg bg-raised border border-border disabled:opacity-40 hover:bg-surface text-text-primary"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {id && <RecordDrawer key={id} kind="anomaly" id={id} close={() => update('id','')}/>}
    </div>
  );
};
