import { QueryError } from '../../components/QueryError';
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../services/api';
import { ShieldCheck, Server, Database, Radio, Cpu, Layers, RefreshCw } from 'lucide-react';

export const SystemHealthPage: React.FC = () => {
  const { data: health, isLoading, refetch, isFetching, isError } = useQuery({
    queryKey: ['system-health'],
    queryFn: () => api.getSystemHealth(),
    refetchInterval: 5000,
  });

  if (isError && !health) return <QueryError resource="system health" retry={() => void refetch()} />;
  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-text-muted font-mono text-xs gap-3">
        <div className="w-6 h-6 border-2 border-accent-primary border-t-transparent rounded-full animate-spin" />
        <span>Polling cluster readiness endpoints...</span>
      </div>
    );
  }

  const components = [
    { name: 'Spring Boot Backend', key: 'backend', icon: Server, data: health?.backend },
    { name: 'Database (PostgreSQL / H2)', key: 'postgresql', icon: Database, data: health?.postgresql },
    { name: 'Event Pipeline (Kafka / In-Proc)', key: 'kafka', icon: Layers, data: health?.kafka },
    { name: 'Pipeline Consumer Listeners', key: 'consumers', icon: Cpu, data: health?.consumers },
    { name: 'Redis Infrastructure', key: 'redis', icon: Layers, data: health?.redis },
    { name: 'Statistical Anomaly Detector', key: 'detector', icon: ShieldCheck, data: health?.detector },
    { name: 'SSE Real-time Gateway', key: 'sse', icon: Radio, data: health?.sse },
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
          className="px-3 py-1.5 rounded-lg border border-border bg-surface hover:bg-raised text-xs font-mono text-text-muted hover:text-text-primary flex items-center gap-1.5 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="font-semibold">Ingestion outbox · {health?.metrics.databaseWriteReady == null ? 'Write state unknown' : health.metrics.databaseWriteReady ? 'Writable' : 'Writes blocked'}</h2>
        <p className="text-sm">Overdue {health?.metrics.outboxOverdue ?? '—'} · Pending dead letters {health?.metrics.outboxDeadLettersPending ?? '—'} · Checked {health?.timestamp ? new Date(health.timestamp).toLocaleString() : '—'}</p>
        <p className="text-sm text-text-secondary">Pending: {health?.metrics.outboxPending ?? 'Unavailable'} · Previously failed and awaiting completion: {health?.metrics.outboxPendingRetried ?? 'Unavailable'}</p>
      </section>
      {/* Cluster Health Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {components.map((c) => {
          const Icon = c.icon;
          const status = c.data?.status || 'UNKNOWN';
          const isUp = status === 'UP';
          const isOptimization = ['OPTIMIZATION_FALLBACK', 'DISABLED', 'IDLE', 'UNKNOWN'].includes(status);

          return (
            <div key={c.key} className="p-4 rounded-xl bg-surface border border-border flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <Icon className="w-4 h-4 text-accent-primary" />
                    <h3 className="font-semibold text-sm text-text-primary">{c.name}</h3>
                  </div>
                  <span
                    className={`badge ${
                      isUp
                        ? 'badge-success'
                        : isOptimization
                        ? 'badge-neutral'
                        : status === 'DEGRADED' ? 'badge-warning' : 'badge-critical'
                    }`}
                  >
                    {status.replace(/_/g, ' ')}
                  </span>
                </div>
                <p className="text-xs text-text-secondary font-mono leading-relaxed">{c.data?.details || 'N/A'}</p>
              </div>

              {c.data?.latencyMs != null && (
                <div className="mt-3 pt-2 border-t border-border flex items-center justify-between text-[11px] font-mono text-text-muted">
                  <span>Probe Latency:</span>
                  <span className="text-text-primary font-bold">{c.data.latencyMs} ms</span>
                </div>
              )}
            </div>
          );
        })}
      </div>



    </div>
  );
};
