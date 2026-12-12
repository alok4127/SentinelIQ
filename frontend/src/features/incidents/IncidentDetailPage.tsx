import { usePermission } from '../../hooks/useAccess';
import { InvestigationPanel } from './InvestigationPanel';
import { QueryError } from '../../components/QueryError';
import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../services/api';
import {
  ArrowLeft,
  CheckCircle,
  FileText,
  Activity,
  History,
  Check,
  Layers,
  Search,
  RotateCcw,
} from 'lucide-react';

export const IncidentDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  return id ? <IncidentView key={id} id={id} /> : null;
};

const IncidentView = ({ id }: { id: string }) => {
  const [evidencePage, setEvidencePage] = useState(0);
  const [historyPage, setHistoryPage] = useState(0);
  const canInvestigate = usePermission('INVESTIGATE');
  const canResolve = usePermission('RESOLVE');
  const queryClient = useQueryClient();
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const { data: incident, isLoading, isError, refetch } = useQuery({
    queryKey: ['incident', id, evidencePage, historyPage],
    queryFn: () => api.getIncidentById(id, evidencePage, historyPage),
    enabled: !!id,

  });

  const ackMutation = useMutation({
    mutationFn: () => api.acknowledgeIncident(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['incident', id] });
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
      showToast('Incident successfully acknowledged.');
    },
  });

  const investigateMutation = useMutation({
    mutationFn: () => api.investigateIncident(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['incident', id] });
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
      showToast('Status transitioned to INVESTIGATING.');
    },
  });

  const resolveMutation = useMutation({
    mutationFn: () => api.resolveIncident(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['incident', id] });
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
      showToast('Incident marked as RESOLVED.');
    },
  });

  const reopenMutation = useMutation({
    mutationFn: () => api.reopenIncident(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['incident', id] });
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
      showToast('Incident reopened to OPEN status.');
    },
  });

  if (isError && !incident) return <QueryError resource="the incident" retry={() => void refetch()} />;
  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-text-muted font-mono text-xs gap-3">
        <div className="w-6 h-6 border-2 border-accent-primary border-t-transparent rounded-full animate-spin" />
        <span>Loading incident investigation dossier...</span>
      </div>
    );
  }

  if (!incident) {
    return (
      <div className="p-8 text-center text-text-muted font-mono text-xs border border-dashed border-border rounded-xl">
        Incident not found or no longer active.
      </div>
    );
  }

  const isResolved = incident.status === 'RESOLVED';
  const isAcked = incident.status === 'ACKNOWLEDGED';
  const isInvestigating = incident.status === 'INVESTIGATING';
  const isOpen = incident.status === 'OPEN';

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {isError && <p role="status" className="text-sm text-warning">Refresh failed. Showing the last available data.</p>}
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-20 right-6 z-50 p-3 rounded-lg bg-surface border border-accent-primary shadow-xl text-xs font-mono text-text-primary flex items-center gap-2 event-slide-in">
          <CheckCircle className="w-4 h-4 text-accent-primary" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Back Link & Header */}
      <div>
        <Link
          to="/incidents"
          className="inline-flex items-center gap-1.5 text-xs font-mono text-text-muted hover:text-text-primary transition-colors mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Incidents
        </Link>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`badge ${
                incident.severity === 'CRITICAL'
                  ? 'badge-critical'
                  : incident.severity === 'ERROR'
                  ? 'badge-warning'
                  : 'badge-info'
              }`}
            >
              {incident.severity}
            </span>
            <span
              className={`badge ${
                isOpen
                  ? 'badge-critical'
                  : isAcked
                  ? 'badge-warning'
                  : isInvestigating
                  ? 'badge-info'
                  : 'badge-success'
              }`}
            >
              {incident.status}
            </span>
            <h1 className="text-lg font-bold text-text-primary tracking-tight font-mono">{incident.id}</h1>
          </div>

          {/* Incident Lifecycle Action Buttons */}
          <div className="flex items-center gap-2.5 flex-wrap">
            {canInvestigate && isOpen && (
              <button
                onClick={() => ackMutation.mutate()}
                disabled={ackMutation.isPending}
                className="px-3.5 py-1.5 rounded-lg bg-warning/15 text-warning border border-warning/30 hover:bg-warning/25 font-mono font-bold text-xs transition-colors flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                {ackMutation.isPending ? 'Acknowledging...' : 'Acknowledge'}
              </button>
            )}

            {canInvestigate && (isOpen || isAcked) && (
              <button
                onClick={() => investigateMutation.mutate()}
                disabled={investigateMutation.isPending}
                className="px-3.5 py-1.5 rounded-lg bg-accent-primary/15 text-accent-primary border border-accent-primary/30 hover:bg-accent-primary/25 font-mono font-bold text-xs transition-colors flex items-center gap-1.5"
              >
                <Search className="w-3.5 h-3.5" />
                {investigateMutation.isPending ? 'Updating...' : 'Investigate'}
              </button>
            )}

            {canResolve && !isResolved && (
              <button
                onClick={() => resolveMutation.mutate()}
                disabled={resolveMutation.isPending}
                className="btn-primary py-1.5 text-xs"
              >
                <CheckCircle className="w-3.5 h-3.5" />
                {resolveMutation.isPending ? 'Resolving...' : 'Resolve Incident'}
              </button>
            )}

            {isResolved && (
              <>
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-success/15 text-success text-xs font-mono font-bold border border-success/30">
                  <CheckCircle className="w-3.5 h-3.5" /> Resolved at{' '}
                  {incident.resolvedAt ? new Date(incident.resolvedAt).toLocaleTimeString() : 'N/A'}
                </div>
                {canResolve && <button
                  onClick={() => reopenMutation.mutate()}
                  disabled={!canResolve || reopenMutation.isPending}
                  className="px-3.5 py-1.5 rounded-lg bg-raised text-text-muted hover:text-text-primary border border-border hover:bg-surface font-mono font-bold text-xs transition-colors flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {reopenMutation.isPending ? 'Reopening...' : 'Reopen'}
                </button>}
              </>
            )}
          </div>
        </div>
        <h2 className="text-base font-semibold text-text-primary mt-2">{incident.title}</h2>
      </div>

      <InvestigationPanel incident={incident} />
      <div className="flex flex-wrap gap-4 text-xs">
        {[
          { label: 'Evidence', page: evidencePage, setPage: setEvidencePage, more: incident.moreEvidence },
          { label: 'Audit history', page: historyPage, setPage: setHistoryPage, more: incident.moreHistory },
        ].map(({ label, page, setPage, more }) => (
          <div key={label} className="flex items-center gap-2">
            <button className="btn-secondary" aria-label={`Newer ${label}`} disabled={!page} onClick={() => setPage(page - 1)}>Newer</button>
            <span>{label} page {page + 1}</span>
            <button className="btn-secondary" aria-label={`Older ${label}`} disabled={!more} onClick={() => setPage(page + 1)}>Older</button>
          </div>
        ))}
      </div>
      {[ackMutation, investigateMutation, resolveMutation, reopenMutation].some(m => m.isError) &&
        <p role="alert">The status update failed. Refresh the incident and retry.</p>}
      {/* Investigation Summary & Root Cause Card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* Executive Summary */}
          <div className="p-5 rounded-xl bg-surface border border-border space-y-4">
            <div>
              <h3 className="text-xs font-mono uppercase text-text-muted tracking-wider mb-1.5 flex items-center gap-2">
                <FileText className="w-3.5 h-3.5 text-accent-primary" /> Incident Summary
              </h3>
              <p className="text-xs text-text-primary leading-relaxed">{incident.summary}</p>
            </div>

            <div className="pt-3 border-t border-border flex flex-wrap gap-4 text-xs font-mono text-text-muted">
              <div>
                <span>Started:</span>{' '}
                <span className="text-text-primary font-semibold">{new Date(incident.startedAt).toLocaleString()}</span>
              </div>
              {incident.acknowledgedAt && (
                <div>
                  <span>Acknowledged:</span>{' '}
                  <span className="text-text-primary font-semibold">{new Date(incident.acknowledgedAt).toLocaleTimeString()}</span>
                </div>
              )}
              {incident.resolvedAt && (
                <div>
                  <span>Resolved:</span>{' '}
                  <span className="text-success font-semibold">{new Date(incident.resolvedAt).toLocaleTimeString()}</span>
                </div>
              )}
            </div>
          </div>

          {/* Inspectable Evidence Chain */}
          <div className="p-5 rounded-xl bg-surface border border-border">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-accent-primary" />
                <h3 className="font-semibold text-sm text-text-primary">Recorded correlation explanations</h3>
              </div>
              <span className="text-xs font-mono text-text-muted">
                {incident.evidence?.length || 0} correlated signals
              </span>
            </div>

            <p className="mb-3 text-xs text-text-muted">Historical entries retain the detector’s original wording. Weights show the contribution of each rule to the original match.</p>
            <div className="space-y-3">
              {incident.evidence?.map((ev, index) => (
                <div
                  key={ev.id}
                  className="p-3.5 rounded-xl bg-raised border border-border hover:border-accent-primary/40 transition-all text-xs"
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-accent-primary/15 text-accent-primary flex items-center justify-center font-mono font-bold text-[10px]">
                        #{index + 1}
                      </span>
                      <span className="font-mono font-bold text-accent-secondary uppercase text-[11px]">
                        {ev.type}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-mono">
                      <span className="text-[10px] text-text-muted">Correlation Weight:</span>
                      <span className="px-2 py-0.5 rounded bg-surface border border-border text-text-primary font-bold text-[11px]">
                        {Math.round(ev.weight * 100)}%
                      </span>
                    </div>
                  </div>
                  <p className="text-text-primary font-mono text-xs leading-relaxed bg-surface p-2.5 rounded-lg border border-border">
                    {ev.explanation}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-4 text-[10px] font-mono text-text-muted">
                    {ev.eventId && <span>Event ID: {ev.eventId}</span>}
                    {ev.anomalyId && <span>Anomaly ID: {ev.anomalyId}</span>}
                    <span>Timestamp: {new Date(ev.createdAt).toLocaleTimeString()}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Related Telemetry Events Table */}
          {incident.relatedEvents && incident.relatedEvents.length > 0 && (
            <div className="p-5 rounded-xl bg-surface border border-border">
              <div className="flex items-center gap-2 mb-3">
                <Activity className="w-4 h-4 text-accent-secondary" />
                <h3 className="font-semibold text-sm text-text-primary">Correlated Telemetry Events</h3>
              </div>
              <div className="space-y-2">
                {incident.relatedEvents.map((ev) => (
                  <div
                    key={ev.eventId}
                    className="p-3 rounded-lg bg-raised border border-border font-mono text-xs flex items-center justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-text-primary font-bold">{ev.service}</span>
                        <span className="text-text-muted">|</span>
                        <span className="text-text-secondary">{ev.message}</span>
                      </div>
                      <div className="text-[10px] text-text-muted mt-1">
                        Trace: {ev.traceId || 'N/A'} | Event ID: {ev.eventId}
                      </div>
                    </div>
                    <span
                      className={`badge ${
                        ev.severity === 'CRITICAL'
                          ? 'badge-critical'
                          : ev.severity === 'ERROR'
                          ? 'badge-warning'
                          : 'badge-info'
                      }`}
                    >
                      {ev.severity}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Affected Services & Audit Trail */}
        <div className="space-y-6">
          {/* Affected Services */}
          <div className="p-5 rounded-xl bg-surface border border-border">
            <h3 className="font-semibold text-sm text-text-primary mb-3">Affected Microservices</h3>
            <div className="space-y-2">
              {incident.affectedServices?.map((svc) => (
                <Link
                  key={svc}
                  to={`/services/${encodeURIComponent(svc)}`}
                  className="flex items-center justify-between p-2.5 rounded-lg bg-raised border border-border hover:border-accent-primary/50 text-xs font-mono transition-colors"
                >
                  <span className="font-bold text-text-primary">{svc}</span>
                  <span className="text-accent-primary hover:underline text-[11px]">Inspect →</span>
                </Link>
              ))}
            </div>
          </div>

          {/* Immutable Audit Log History */}
          <div className="p-5 rounded-xl bg-surface border border-border">
            <div className="flex items-center gap-2 mb-3">
              <History className="w-4 h-4 text-text-muted" />
              <h3 className="font-semibold text-sm text-text-primary">Append-Only Audit Trail</h3>
            </div>
            <div className="space-y-2.5">
              {incident.auditTrail?.length === 0 ? (
                <div className="text-xs text-text-muted font-mono">No audit actions recorded yet.</div>
              ) : (
                incident.auditTrail?.map((log) => (
                  <div key={log.id} className="p-2.5 rounded-lg bg-raised border border-border text-xs font-mono">
                    <div className="flex items-center justify-between text-[10px] text-text-muted mb-1">
                      <span className="font-bold text-accent-secondary">{log.actor}</span>
                      <span>{new Date(log.createdAt).toLocaleTimeString()}</span>
                    </div>
                    <div className="text-text-primary font-bold text-[11px] uppercase mb-0.5">{log.action}</div>
                    <div className="text-text-muted text-[10px]">{log.details}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
