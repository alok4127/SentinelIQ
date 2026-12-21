import { metricName, incidentName, measurement } from '../../components/Signals';
import { QueryError } from '../../components/QueryError';
import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../services/api';
import { Play, Square, AlertTriangle, ShieldCheck, Flame, Zap, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';

const scenarios = [
  { id: 'NORMAL', name: 'Normal traffic', Icon: ShieldCheck,
    description: 'Successful requests across six services to establish a latency baseline.' },
  { id: 'GRADUAL_DEGRADATION', name: 'Gradual degradation', Icon: AlertTriangle,
    description: 'Payment requests slow down as simulated connection-pool pressure increases.' },
  { id: 'CASCADING_FAILURE', name: 'Checkout outage', Icon: Flame,
    description: 'Starts with healthy checkout traffic, then sends failures along the same payment, order and gateway traces.' },
] as const;

export const SimulatorPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [selectedScenario, setSelectedScenario] = useState<string>('CASCADING_FAILURE');
  const [rate, setRate] = useState<number>(10);
  const [duration, setDuration] = useState<number>(60);

  const { data: status, isError, refetch, isLoading } = useQuery({
    queryKey: ['simulator-status'],
    queryFn: () => api.getSimulatorStatus(),
    refetchInterval: 1200,
  });

  const { data: recentAnomaliesData } = useQuery({
    queryKey: ['anomalies', 'sim-recent'],
    queryFn: () => api.getAnomalies(0, 4),
    refetchInterval: 3000,
  });

  const { data: recentIncidentsData } = useQuery({
    queryKey: ['incidents', 'sim-recent'],
    queryFn: () => api.getIncidents({ size: 3 }),
    refetchInterval: 3000,
  });

  const startMutation = useMutation({
    mutationFn: () => api.startSimulator(selectedScenario, rate, duration),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['simulator-status'] });
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['anomalies'] });
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
    },
  });

  const stopMutation = useMutation({
    mutationFn: () => api.stopSimulator(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['simulator-status'] }),
  });

  const isRunning = status?.running || false;
  const recentAnomalies = recentAnomaliesData?.content || [];
  const recentIncidents = recentIncidentsData?.content || [];

  if (isError && !status) return <QueryError resource="simulator status" retry={() => void refetch()} />;
  if (isLoading) return <p role="status" className="p-5 text-text-muted">Loading simulator status...</p>;
  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {isError && <p role="status" className="text-sm text-warning">Refresh failed. Showing the last available data.</p>}
      {(startMutation.isError || stopMutation.isError) && <p role="alert">Simulator command failed. Check connectivity and retry.</p>}
      {/* Title */}
      <div>
        <h1 className="text-xl font-bold text-text-primary tracking-tight">Telemetry Pipeline Simulator</h1>
        <p className="text-xs text-text-muted mt-0.5">
          Generate synthetic service traffic through the live ingestion pipeline.
        </p>
      </div>

      {/* Simulator Control Deck */}
      <div className="p-6 rounded-xl bg-surface border border-border space-y-6">
        <fieldset disabled={isRunning || startMutation.isPending} className="min-w-0">
          <legend className="mb-3 text-sm font-semibold">Scenario</legend>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            {scenarios.map(({ id, name, description, Icon }) => (
              <label key={id} className="simulator-option">
                <input type="radio" name="simulator-scenario" value={id}
                  checked={selectedScenario === id} onChange={() => setSelectedScenario(id)} />
                <span>
                  <strong><Icon size={16} aria-hidden="true" /> {name}</strong>
                  <small>{description}</small>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {/* Sliders: Rate & Duration */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-border font-mono text-xs">
          <div>
            <div className="flex justify-between mb-2">
              <label htmlFor="simulator-rate" className="text-text-muted">Emission rate</label>
              <span className="text-text-primary font-bold">{rate} events/second</span>
            </div>
            <input
              type="range"
              id="simulator-rate"
              min="2"
              max="40"
              value={rate}
              disabled={isRunning}
              onChange={(e) => setRate(parseInt(e.target.value, 10))}
              className="w-full accent-accent-primary cursor-pointer disabled:opacity-50"
            />
          </div>

          <div>
            <div className="flex justify-between mb-2">
              <label htmlFor="simulator-duration" className="text-text-muted">Duration</label>
              <span className="text-text-primary font-bold">{duration} seconds</span>
            </div>
            <input
              type="range"
              id="simulator-duration"
              min="15"
              max="180"
              step="15"
              value={duration}
              disabled={isRunning}
              onChange={(e) => setDuration(parseInt(e.target.value, 10))}
              className="w-full accent-accent-primary cursor-pointer disabled:opacity-50"
            />
          </div>
        </div>

        {/* Action Controls & Progress Status */}
        <div className="pt-4 border-t border-border flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {!isRunning ? (
              <button
                onClick={() => startMutation.mutate()}
                disabled={startMutation.isPending}
                className="btn-primary"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                {startMutation.isPending ? 'Launching Engine...' : 'Run Scenario'}
              </button>
            ) : (
              <button
                onClick={() => stopMutation.mutate()}
                disabled={stopMutation.isPending}
                className="btn-danger"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Stop Simulation
              </button>
            )}
          </div>

          {/* Real-time Progress Card */}
          {isRunning && (
            <div className="flex-1 max-w-md p-3 rounded-lg bg-raised border border-border font-mono text-xs">
              <div className="flex justify-between text-[11px] mb-1.5">
                <span className="text-accent-primary font-bold">{status?.phase === 'BASELINE' ? 'Sending baseline traffic' : status?.phase === 'FAILURE' ? 'Sending checkout failures' : 'Sending traffic'}</span>
                <span className="text-text-muted">{status?.remainingSeconds}s remaining</span>
              </div>
              <div role="progressbar" aria-label="Simulation progress" aria-valuemax={status?.durationSeconds || duration} aria-valuenow={(status?.durationSeconds || duration) - (status?.remainingSeconds ?? 0)} className="w-full h-2 rounded-full bg-border overflow-hidden">
                <div
                  className="h-full bg-accent-primary transition-all duration-1000"
                  style={{
                    width: `${Math.min(100, Math.max(0, 100 - ((status?.remainingSeconds || 0) / (status?.durationSeconds || duration)) * 100))}%`,
                  }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-text-muted mt-1.5">
                <span>Emitted: {status?.eventsEmitted} {status?.eventsEmitted === 1 ? 'event' : 'events'}</span>
                <span>Rate: {status?.currentRate} eps</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Resulting Impact Telemetry Grid (Phase 4.5: Resulting Anomalies & Correlated Incidents) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Resulting Incidents */}
        <div className="p-5 rounded-xl bg-surface border border-border">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-accent-primary" />
              <h3 className="font-semibold text-sm text-text-primary">Pipeline Correlated Incidents</h3>
            </div>
            <Link to="/incidents" className="text-xs text-accent-primary hover:underline font-mono">
              View All →
            </Link>
          </div>
          <div className="space-y-2">
            {recentIncidents.length === 0 ? (
              <div className="p-4 rounded-lg bg-raised border border-border text-xs text-text-muted font-mono text-center">
                No incidents triggered yet. Run Scenario 3 to induce a cascading failure.
              </div>
            ) : (
              recentIncidents.map((inc) => (
                <Link
                  key={inc.id}
                  to={`/incidents/${inc.id}`}
                  className="block p-3 rounded-lg bg-raised border border-border hover:border-accent-primary/40 text-xs font-mono transition-colors"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className={`badge ${inc.severity === 'CRITICAL' ? 'badge-critical' : 'badge-warning'}`}>
                      {inc.severity}
                    </span>
                    <span className="text-[10px] text-text-muted">{new Date(inc.startedAt).toLocaleTimeString()}</span>
                  </div>
                  <h4 className="font-semibold text-text-primary text-xs truncate">{incidentName(inc.title)}</h4>
                </Link>
              ))
            )}
          </div>
        </div>

        {/* Resulting Anomalies */}
        <div className="p-5 rounded-xl bg-surface border border-border">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-warning" />
              <h3 className="font-semibold text-sm text-text-primary">Statistical Anomaly Triggers</h3>
            </div>
            <Link to="/anomalies" className="text-xs text-accent-primary hover:underline font-mono">
              Registry →
            </Link>
          </div>
          <div className="space-y-2">
            {recentAnomalies.length === 0 ? (
              <div className="p-4 rounded-lg bg-raised border border-border text-xs text-text-muted font-mono text-center">
                No recent anomalies available.
              </div>
            ) : (
              recentAnomalies.map((a) => (
                <div
                  key={a.id}
                  className="p-3 rounded-lg bg-raised border border-border flex items-center justify-between text-xs font-mono"
                >
                  <div>
                    <span className="font-bold text-text-primary">{a.service}</span>
                    <span className="text-text-muted text-[10px] block"><Link className="underline" to={'/anomalies?id=' + encodeURIComponent(a.id)}>{metricName(a.metric)} · {measurement(a.metric,a.observed)} vs {measurement(a.metric,a.baseline)}</Link></span>
                  </div>
                  <span className="badge badge-warning">{a.score}σ</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Primary Demo Runbook Guide */}
      <div className="p-6 rounded-xl bg-surface border border-border">
        <h3 className="font-semibold text-sm text-text-primary mb-2 flex items-center gap-2">
          Investigation steps
        </h3>
        <p className="text-xs text-text-secondary leading-relaxed mb-4">
          To observe the end-to-end distributed system behavior described in the specification:
        </p>
        <ol className="space-y-2 text-xs font-mono text-text-secondary list-decimal list-inside pl-1">
          <li>
            <strong className="text-text-primary">Trigger Cascading Failure:</strong> Click &quot;Run Scenario&quot; with Scenario 3 selected above.
          </li>
          <li>
            <strong className="text-text-primary">Watch Real-time Ingestion:</strong> Navigate to{' '}
            <Link to="/events" className="text-accent-primary hover:underline">Events Stream</Link> to observe events processing through the pipeline.
          </li>
          <li>
            <strong className="text-text-primary">Observe Anomaly Detection:</strong> Check{' '}
            <Link to="/anomalies" className="text-accent-primary hover:underline">Anomalies</Link> as rolling z-score detectors flag latency spikes &gt; 3.0σ.
          </li>
          <li>
            <strong className="text-text-primary">Inspect Correlated Incident:</strong> Go to{' '}
            <Link to="/incidents" className="text-accent-primary hover:underline">Incidents</Link> to inspect the weighted evidence chain (Trace ID match, topology traversal).
          </li>
          <li>
            <strong className="text-text-primary">Acknowledge & Resolve:</strong> Click &quot;Acknowledge Incident&quot; and &quot;Resolve Incident&quot; to test the append-only audit lifecycle.
          </li>
        </ol>
      </div>
    </div>
  );
};
