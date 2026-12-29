import { QueryError } from '../../components/QueryError';
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../services/api';
import { RefreshCw } from 'lucide-react';

export const SystemHealthPage: React.FC = () => {
  const [onlyIssues, setOnlyIssues] = React.useState(false);
  const { data: health, isLoading, refetch, isFetching, isError } = useQuery({
    queryKey: ['system-health'],
    queryFn: () => api.getSystemHealth(),
    refetchInterval: 5000,
  });

  if (isError && !health) return <QueryError resource="system health" retry={() => void refetch()} />;
  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-text-muted text-xs gap-3">
        <div className="w-6 h-6 border-2 border-accent-primary border-t-transparent rounded-full animate-spin" />
        <span>Polling cluster readiness endpoints...</span>
      </div>
    );
  }

  const components = [
    { name: 'Spring Boot Backend', key: 'backend', data: health?.backend },
    { name: 'Database (PostgreSQL / H2)', key: 'postgresql', data: health?.postgresql },
    { name: 'Event Pipeline (Kafka / In-Proc)', key: 'kafka', data: health?.kafka },
    { name: 'Pipeline Consumer Listeners', key: 'consumers', data: health?.consumers },
    { name: 'Redis Infrastructure', key: 'redis', data: health?.redis },
    { name: 'Statistical Anomaly Detector', key: 'detector', data: health?.detector },
    { name: 'SSE Real-time Gateway', key: 'sse', data: health?.sse },
  ];

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {isError && <p role="status" className="text-sm text-warning">Refresh failed. Showing the last available data.</p>}
      {/* Title */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-text-primary tracking-tight">System Health & Infrastructure</h1>
          <p className="text-xs text-text-muted mt-0.5">
            Component probes and the current ingestion backlog
          </p>
        </div>

        <button
          onClick={() => refetch()}
          disabled={isFetching}
          className="px-3 py-1.5 rounded-lg border border-border bg-surface hover:bg-raised text-xs text-text-muted hover:text-text-primary flex items-center gap-1.5 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="font-semibold">Ingestion outbox, {health?.metrics.databaseWriteReady == null ? 'write state unknown' : health.metrics.databaseWriteReady ? 'writable' : 'writes blocked'}</h2>
        <p className="text-sm">Overdue {health?.metrics.outboxOverdue ?? '—'}, Pending dead letters {health?.metrics.outboxDeadLettersPending ?? '—'}, Checked {health?.timestamp ? new Date(health.timestamp).toLocaleString() : '—'}</p>
        <p className="text-sm text-text-secondary">Pending: {health?.metrics.outboxPending ?? 'Unavailable'}, Previously failed and awaiting completion: {health?.metrics.outboxPendingRetried ?? 'Unavailable'}</p>
      </section>
      <section aria-label="Component checks">
        <div className="checks-heading">
          <h2 className="font-semibold">Component checks</h2>
          <label><input type="checkbox" checked={onlyIssues}
            onChange={event => setOnlyIssues(event.target.checked)} /> Hide healthy components</label>
        </div>
        {onlyIssues && components.every(c => c.data?.status === 'UP') &&
          <p role="status">All components reported healthy.</p>}
        {components.filter(c => !onlyIssues || c.data?.status !== 'UP').map(c => {
          const status = c.data?.status || 'UNKNOWN';
          const neutral = ['OPTIMIZATION_FALLBACK', 'DISABLED', 'IDLE', 'UNKNOWN'].includes(status);
          const tone = status === 'UP' ? 'success' : neutral ? 'neutral' : status === 'DEGRADED' ? 'warning' : 'critical';
          return (
            <div key={c.key} className="component-check">
              <h3>{c.name}</h3>
              <span className={'badge badge-' + tone}>{status.replace(/_/g, ' ')}</span>
              <p>{c.data?.details || 'No diagnostic details available.'}</p>
              {c.data?.latencyMs != null && <span>Probe latency {c.data.latencyMs} ms</span>}
            </div>
          );
        })}
      </section>



    </div>
  );
};
