import { QueryError } from '../../components/QueryError';
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../services/api';
import { Link } from 'react-router-dom';
import { useFilters } from '../../hooks/useFilters';
import { countTotal, TelemetryCharts } from '../../components/TelemetryCharts';
import { Clock, AlertTriangle, TrendingUp, Activity, Server } from 'lucide-react';

export const AnalyticsPage: React.FC = () => {
  const {field,update} = useFilters();
  const windowRange = ['15m','1h','6h','24h'].find(v => v === field('window')) ?? '1h';

  const { data: analytics, isLoading, isError, refetch } = useQuery({
    queryKey: ['analytics', windowRange],
    queryFn: ({ signal }) => api.getAnalyticsOverview(windowRange, signal),
    refetchInterval: 60000,
  });

  if (isError && !analytics) return <QueryError resource="analytics" retry={() => void refetch()} />;
  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-text-muted font-mono text-xs gap-3">
        <div className="w-6 h-6 border-2 border-accent-primary border-t-transparent rounded-full animate-spin" />
        <span>Compiling analytics aggregates...</span>
      </div>
    );
  }

  const metrics = analytics?.investigation;
  const volume = countTotal(analytics?.timeSeriesVolume, 'events');
  const serviceSummary = analytics?.serviceHealthSummary || [];

  return (
    <div className="space-y-6">
      {isError && <p role="status" className="text-sm text-warning">Refresh failed. Showing the last available data.</p>}
      {/* Title & Window Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-text-primary tracking-tight">Reliability trends</h1>
          <p className="text-xs text-text-muted mt-0.5">
            Compare event volume, latency and incident response across services.
          </p>
        </div>
        <div role="group" aria-label="Analytics time window" className="flex items-center gap-1 bg-surface border border-border p-1 rounded-lg text-xs font-mono">
          {['15m', '1h', '6h', '24h'].map((w) => (
            <button
              key={w}
              aria-pressed={windowRange === w}
              onClick={() => update('window',w)}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                windowRange === w
                  ? 'bg-raised text-accent-primary font-bold shadow-sm'
                  : 'text-text-muted hover:text-text-primary'
              }`}
            >
              {w}
            </button>
          ))}
        </div>
      </div>

      {metrics && <section className="rounded-xl bg-surface border border-border p-4 space-y-2 text-sm">
        <h2 className="font-semibold">Incident response in this window</h2>
        <p>{metrics.incidents} incidents started · {metrics.anomalies} anomaly records created</p>
        <p>Previous equal window · {metrics.previousIncidents} incidents started · {metrics.previousAnomalies} anomaly records created</p>
        <p>Mean time to first acknowledgement · {metrics.mttaMinutes == null ? 'No eligible samples' : metrics.mttaMinutes.toFixed(1) + ' min'} ({metrics.acknowledgedSamples})</p>
        <p>{metrics.severity.map(row => `${row.severity}: ${row.incidents} (previous ${row.previousIncidents})`).join(' · ') || 'No incident severity observations.'}</p>
        <details><summary>Impact, recurrence and service telemetry</summary>
          <p>Distinct incidents per service with linked anomalies. Each incident after the first counts as a recurrence in this window.</p>
          {metrics.affected.map(s => <p key={s.service}>{s.service} · {s.incidents} incidents · {Math.max(0, s.incidents - 1)} recurrences</p>)}
          <p className="mt-2">Share of recorded events below ERROR severity, by service (up to 50 services by volume).</p>
          {metrics.reliability.map(s => <p key={s.service}>{s.service} · {s.samples > 0 ? ((s.samples - s.errors) * 100 / s.samples).toFixed(1) + '% of ' + s.samples + ' events' : 'No samples'}</p>)}
          {!metrics.reliability.length && <p>No telemetry in this window.</p>}
        </details>
      </section>}
      {/* Highlights Grid (Phase 4.4) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 font-mono">
        <div className="p-4 rounded-xl bg-surface border border-border">
          <div className="flex items-center justify-between text-text-muted mb-1 text-xs">
            <span>Mean time to resolve</span>
            <Clock className="w-4 h-4 text-success" />
          </div>
          <div className="text-2xl font-bold text-text-primary">{metrics?.mttrMinutes == null ? 'No eligible samples' : metrics.mttrMinutes.toFixed(1) + ' min'}</div>
          <span className="text-[10px] text-text-muted">Created in window · {metrics?.resolvedSamples ?? 0} resolved samples</span>
        </div>

        <div className="p-4 rounded-xl bg-surface border border-border">
          <div className="flex items-center justify-between text-text-muted mb-1 text-xs">
            <span>Window Event Count</span>
            <Activity className="w-4 h-4 text-accent-secondary" />
          </div>
          <div className="text-2xl font-bold text-text-primary">
            {volume?.toLocaleString() ?? '—'}
          </div>
          <span className="text-[10px] text-text-muted">Processed through ingestion pipeline</span>
        </div>

        <div className="p-4 rounded-xl bg-surface border border-border">
          <div className="flex items-center justify-between text-text-muted mb-1 text-xs">
            <span>Window Error Rate</span>
            <AlertTriangle className="w-4 h-4 text-warning" />
          </div>
          <div className="text-2xl font-bold text-text-primary">{volume ? analytics?.errorRatePercent + '%' : 'No samples'}</div>
          <span className="text-[10px] text-text-muted">ERROR or CRITICAL events / all events</span>
        </div>

        <div className="p-4 rounded-xl bg-surface border border-border">
          <div className="flex items-center justify-between text-text-muted mb-1 text-xs">
            <span>P99 Tail Latency</span>
            <TrendingUp className="w-4 h-4 text-accent-primary" />
          </div>
          <div className="text-2xl font-bold text-text-primary">{analytics?.latencySamples ? analytics.p99LatencyMs + ' ms' : 'No samples'}</div>
          <span className="text-[10px] text-text-muted">99th percentile of recorded latencies</span>
        </div>
      </div>

      <TelemetryCharts key={windowRange} data={analytics} range={windowRange} />

      {/* Service-Level Comparisons (Phase 4.4: Latency & Throughput per service) */}
      <div className="p-5 rounded-xl bg-surface border border-border">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-accent-primary" />
            <h3 className="font-semibold text-sm text-text-primary">Service readings</h3>
          </div>
          <span className="text-xs font-mono text-text-muted">{serviceSummary.length} Monitored Services</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-raised text-text-muted border-b border-border uppercase text-[10px]">
              <tr>
                <th className="py-2.5 px-3">Service Name</th>
                <th className="py-2.5 px-3">Tier</th>
                <th className="py-2.5 px-3">Health Status</th>
                <th className="py-2.5 px-3">Throughput (eps)</th>
                <th className="py-2.5 px-3">P95 Latency</th>
                <th className="py-2.5 px-3">Error Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {serviceSummary.map((s) => (
                <tr key={s.service} className="hover:bg-raised/50 transition-colors">
                  <td className="py-3 px-3 font-bold text-text-primary"><Link className="underline" to={'/services/' + encodeURIComponent(s.service)}>{s.service}</Link></td>
                  <td className="py-3 px-3 text-text-muted">{s.tier}</td>
                  <td className="py-3 px-3">
                    <span
                      className={`badge ${
                        s.health === 'HEALTHY'
                          ? 'badge-success'
                          : s.health === 'DEGRADED'
                          ? 'badge-warning'
                          : 'badge-critical'
                      }`}
                    >
                      {s.health}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-text-primary">{s.throughput} eps</td>
                  <td className="py-3 px-3 text-accent-primary font-bold">{s.p95 == null ? 'No samples' : s.p95 + ' ms'}</td>
                  <td className="py-3 px-3">
                    <span className={s.errorRate > 3 ? 'text-critical font-bold' : 'text-text-primary'}>
                      {s.errorRate}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
