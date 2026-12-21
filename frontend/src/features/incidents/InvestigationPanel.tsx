import { metricName, incidentName } from '../../components/Signals';
import { usePermission } from '../../hooks/useAccess';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../services/api';
import type { IncidentDetail } from '../../types';

function orderTime(at: string) {
  const milliseconds = Date.parse(at);
  return Number.isFinite(milliseconds) ? milliseconds : Infinity;
}

export function timeline(incident: IncidentDetail) {
  return [
    ...(incident.relatedEvents ?? []).map(e => ({ key: 'event-' + e.eventId, at: e.occurredAt, label: 'Event occurred', href: '/events?id=' + encodeURIComponent(e.eventId), text: e.service + ' · ' + e.message })),
    ...(incident.relatedAnomalies ?? []).map(a => ({ key: 'anomaly-' + a.id, at: a.windowEnd, label: 'Anomaly window ended', href: '/anomalies?id=' + encodeURIComponent(a.id),
      text: `${a.service} · ${metricName(a.metric)} · observed ${a.observed}, baseline ${a.baseline}` })),
    ...(incident.evidence ?? []).map(e => ({ key: 'evidence-' + e.id, at: e.createdAt, label: 'Evidence recorded', text: e.explanation })),
    ...(incident.auditTrail ?? []).map(a => ({ key: 'audit-' + a.id, at: a.createdAt, label: a.action, text: a.details })),
  ].sort((a, b) => orderTime(a.at) - orderTime(b.at) || a.key.localeCompare(b.key));
}

export function InvestigationPanel({ incident }: { incident: IncidentDetail }) {
  const canInvestigate = usePermission('INVESTIGATE');
  const [type, setType] = useState('EVIDENCE_REVIEW');
  const [text, setText] = useState('');
  const client = useQueryClient();
  const note = useMutation({
    mutationFn: () => api.addIncidentNote(incident.id, type, text.trim()),
    onSuccess: () => {
      setText('');
      void client.invalidateQueries({ queryKey: ['incident', incident.id] });
    },
  });
  const [frozen, freeze] = useState<ReturnType<typeof timeline>>();
  const entries = frozen ?? timeline(incident);
  const end = incident.resolvedAt ? Date.parse(incident.resolvedAt) : Date.now();
  const minutes = Math.floor((end - Date.parse(incident.startedAt)) / 60000);
  return <section className="space-y-4 rounded-xl border border-border bg-surface p-5 text-sm">
    <h2 className="font-semibold">Contributing services and impact</h2>
    <p className="text-text-muted">Root cause is undetermined. Up to 50 candidates are ordered by distinct linked anomalies, earliest detector window end, then service name.</p>
    {Number.isFinite(minutes) && minutes >= 0 && <p>Elapsed since detection · {minutes} min{incident.resolvedAt ? ' at resolution' : ' (ongoing)'}</p>}
    {incident.analysis?.candidates[0] && <div className="next-step">
      Compare the first observations for <strong>{incident.analysis.candidates[0].service}</strong> with
      {' '}<Link className="underline" to={'/events?service=' + encodeURIComponent(incident.analysis.candidates[0].service)}>service events</Link> and
      {' '}<Link className="underline" to={'/topology?service=' + encodeURIComponent(incident.analysis.candidates[0].service)}>dependencies</Link>.
    </div>}
    <ol className="space-y-2">{incident.analysis?.candidates.map(c => <li key={c.service}>
      <Link className="text-accent-primary underline" to={`/services/${encodeURIComponent(c.service)}`}>{c.service}</Link>
      {' · '}{c.anomalies} {c.anomalies === 1 ? 'anomaly' : 'anomalies'} · {c.events} distinct telemetry {c.events === 1 ? 'event' : 'events'}
      {c.firstWindowEnd && <> · first anomaly window ended {new Date(c.firstWindowEnd).toLocaleString()}</>}
    </li>)}</ol>
    {!incident.analysis?.candidates.length && <p>No linked telemetry or anomaly observations.</p>}
    {!!incident.analysis?.firstObservations?.length && <details><summary>First detector observation per candidate</summary>
      {incident.analysis.firstObservations.map(a => <p key={a.id}>{new Date(a.windowEnd).toLocaleString()} · {a.service} · {metricName(a.metric)} · observed {a.observed} against baseline {a.baseline} ({a.id})</p>)}
    </details>}
    {!!incident.analysis?.dependencies?.length && <details><summary>Configured dependencies between observed services</summary>
      <p>These catalog entries can include seeded examples. Propagation direction is unknown.</p>
      {incident.analysis.dependencies.map(d => <p key={JSON.stringify(d)}>{d.service} depends on {d.dependsOn}</p>)}
    </details>}
    {incident.analysis?.related.map(r => <Link key={r.id} className="block text-accent-primary underline" to={`/incidents/${encodeURIComponent(r.id)}`}>
      {incidentName(r.title)} · {r.sharedTraces} shared traces
    </Link>)}
    <div className="inspection-tools"><h3 className="font-semibold">Investigation timeline</h3>
      <button className="console-link" aria-pressed={!!frozen} onClick={() => freeze(frozen ? undefined : entries)}>{frozen ? 'Resume timeline' : 'Pause timeline'}</button>
    </div>
    <p className="text-text-muted">Oldest first within the selected evidence and audit pages.</p>
    {entries.length ? <ol className="history-list max-h-96 overflow-auto">{entries.map(e => <li key={e.key} className="border-l border-border pl-3">
      {Number.isFinite(orderTime(e.at)) ? <time dateTime={e.at}>{new Date(e.at).toLocaleString()}</time> : 'Time unavailable'} · <strong>{e.label}</strong>
      <p className="break-words">{e.text}</p>
      {'href' in e && typeof e.href === 'string' && <Link to={e.href} className="console-link">Inspect record →</Link>}
    </li>)}</ol> : <p>No investigation history on these pages.</p>}
    {canInvestigate && <form className="grid gap-2" onSubmit={e => { e.preventDefault(); if (text.trim()) note.mutate(); }}>
      <label>Investigation entry <select className="bg-raised" value={type} onChange={e => setType(e.target.value)}>
        <option value="EVIDENCE_REVIEW">Evidence review</option><option value="HYPOTHESIS">Root cause hypothesis</option>
        <option value="RESOLUTION_SUMMARY">Resolution summary</option>
        {incident.status === 'RESOLVED' && <option value="POST_INCIDENT_REVIEW">Post-incident review</option>}
      </select></label>
      <label>Note <textarea required maxLength={2000} disabled={note.isPending} className="block w-full bg-raised p-2" value={text} onChange={e => setText(e.target.value)} /></label>
      <button className="btn-primary justify-self-start" disabled={note.isPending || !text.trim()}>Save to audit history</button>
      {note.isError && <p role="alert">Could not save the entry. Your draft is available to retry.</p>}
      {note.isSuccess && <p role="status">Entry saved.</p>}
    </form>}
  </section>;
}
