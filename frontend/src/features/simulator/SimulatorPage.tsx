import { metricName, incidentName, measurement } from '../../components/Signals';
import { QueryError } from '../../components/QueryError';
import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../services/api';
import { Play, Square, Zap, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';

const scenarios = [
  { id: 'NORMAL', name: 'Normal traffic',
    description: 'Successful requests across six services to establish a latency baseline.' },
  { id: 'GRADUAL_DEGRADATION', name: 'Gradual degradation',
    description: 'Payment requests slow down as simulated connection-pool pressure increases.' },
  { id: 'CASCADING_FAILURE', name: 'Checkout outage',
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
          <div className="traffic-choices">
            {scenarios.map(({ id, name, description }) => (
              <label key={id} className="simulator-option">
                <input type="radio" name="simulator-scenario" value={id}
                  checked={selectedScenario === id} onChange={() => setSelectedScenario(id)} />
                <span>
                  <strong>{name}</strong>
                  <small>{description}</small>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {/* Sliders: Rate & Duration */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-border text-xs">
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
                {startMutation.isPending ? 'Starting simulation…' : 'Run Scenario'}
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
            <div className="flex-1 max-w-md p-3 rounded-lg bg-raised border border-border text-xs">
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
              <h2 className="font-semibold text-sm text-text-primary">Related incidents</h2>
            </div>
            <Link to="/incidents" className="text-xs text-accent-primary hover:underline">
              All incidents
            </Link>
          </div>
          <div className="space-y-2">
            {recentIncidents.length === 0 ? (
              <div className="py-3 text-sm text-text-secondary">
                No recent incidents. Try Checkout outage to simulate a failed payment.
              </div>
            ) : (
              recentIncidents.map((inc) => (
                <Link
                  key={inc.id}
                  to={`/incidents/${inc.id}`}
                  className="block py-3 border-b border-border hover:underline text-xs transition-colors"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className={`badge ${inc.severity === 'CRITICAL' ? 'badge-critical' : 'badge-warning'}`}>
                      {inc.severity}
                    </span>
                    <span className="text-[10px] text-text-muted">{new Date(inc.startedAt).toLocaleTimeString()}</span>
                  </div>
                  <h3 className="font-semibold text-text-primary text-xs truncate">{incidentName(inc.title)}</h3>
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
              <h2 className="font-semibold text-sm text-text-primary">Detected anomalies</h2>
            </div>
            <Link to="/anomalies" className="text-xs text-accent-primary hover:underline">
              All anomalies
            </Link>
          </div>
          <div className="space-y-2">
            {recentAnomalies.length === 0 ? (
              <div className="py-3 text-sm text-text-secondary">
                No recent anomalies available.
              </div>
            ) : (
              recentAnomalies.map((a) => (
                <div
                  key={a.id}
                  className="p-3 rounded-lg bg-raised border border-border flex items-center justify-between text-xs"
                >
                  <div>
                    <span className="font-bold text-text-primary">{a.service}</span>
                    <span className="text-text-muted text-[10px] block"><Link className="underline" to={'/anomalies?id=' + encodeURIComponent(a.id)}>{metricName(a.metric)}, {measurement(a.metric,a.observed)} vs {measurement(a.metric,a.baseline)}</Link></span>
                  </div>
                  <span className="badge badge-warning">{a.score}σ</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <section className="py-4 border-t border-border">
        <h2 className="font-semibold mb-2">Follow a simulated request</h2>
        <p className="text-sm text-text-secondary leading-relaxed">
          Choose <strong>Checkout outage</strong> to compare successful requests with later failures.
          Find a request in the <Link to="/events" className="console-link underline">event explorer</Link> and
          follow its trace ID across services. Check <Link to="/anomalies" className="console-link underline">anomalies</Link> for
          changes in latency. If an <Link to="/incidents" className="console-link underline">incident</Link> opens,
          review the affected services and evidence before acknowledging it.
        </p>
      </section>
    </div>
  );
};
