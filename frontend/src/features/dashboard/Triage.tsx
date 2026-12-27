import { useState } from 'react';
import { ArrowRight, Activity, Database, Layers } from 'lucide-react';
import { Link } from 'react-router-dom';
import { elapsed, incidentName, Signal } from '../../components/Signals';
import type { Incident, Service, SystemHealth } from '../../types';

export function Triage({ incidents, total, services, health, stale, canOperate }: {
  incidents: Incident[]; total: number; services?: Service[]; health?: SystemHealth;
  stale: boolean; canOperate: boolean;
}) {
  const failing = services?.filter(s => s.healthStatus !== 'HEALTHY');
  const metrics = health?.metrics;
  const urgent = incidents[0]?.severity === 'CRITICAL' || health?.status === 'DOWN' ||
    metrics?.databaseWriteReady === false || services?.some(s => ['UNHEALTHY','CRITICAL'].includes(s.healthStatus));
  const uncertain = stale || !services?.length || (canOperate && (!health || !metrics?.outboxCountsAvailable || metrics.databaseWriteReady == null));
  const status = urgent ? 'CRITICAL' : total || failing?.length || health?.status === 'DEGRADED' ||
    metrics?.outboxOverdue || metrics?.outboxDeadLettersPending ? 'DEGRADED' : uncertain ? 'UNKNOWN' : 'HEALTHY';
  const [expanded, setExpanded] = useState(false);
  // Never collapse stale readings, incidents, failures or queued work.
  const compact = status === 'HEALTHY' && !metrics?.outboxPending && !incidents.length;
  return <section className="triage" aria-label="Operational health">
    <div className="health-line" data-compact={compact} data-expanded={expanded}>
      <div><Signal value={status} />{stale && <strong className="text-warning">Stale data</strong>}
        {compact && <button type="button" className="health-toggle" aria-expanded={expanded}
          onClick={() => setExpanded(value => !value)}>
          {expanded ? 'Hide details' : 'Details'}
        </button>}
        <Link to="/services"><Activity size={14}/>{services?.length ? (services.length - failing!.length) + ' of ' + services.length + ' services healthy' : 'No service readings'}</Link>
        {canOperate && <Link to="/system-health"><Database size={14}/>Ingestion {metrics?.databaseWriteReady == null ? 'unknown' : metrics.databaseWriteReady ? 'writable' : 'blocked'}</Link>}
        {canOperate && <Link to="/system-health"><Layers size={14}/>{metrics?.outboxCountsAvailable ? metrics.outboxPending + ' pending · ' + metrics.outboxOverdue + ' overdue' : 'Backlog unknown'}</Link>}
      </div>
      <Link className="console-link" to="/incidents?status=ACTIVE">{total} active {total === 1 ? 'incident' : 'incidents'} <ArrowRight size={14}/></Link>
    </div>
    {incidents.map((inc, index) => <article key={inc.id} className={'priority-row level-' + inc.severity}>
      <div className="priority-label"><Signal meter value={inc.severity}/><Signal value={inc.status}/></div>
      <div>
        <Link className="priority-title" to={'/incidents/' + encodeURIComponent(inc.id)}>{incidentName(inc.title)}</Link>
        <div className="affected">{inc.affectedServices.map(name => <Link key={name} to={'/services/' + encodeURIComponent(name)}>{name}</Link>)}</div>
      </div>
      <div className="priority-time"><strong>{elapsed(inc.startedAt)} unresolved</strong>
        <time dateTime={inc.startedAt}>{new Date(inc.startedAt).toLocaleString()}</time>
      </div>
      <Link className={index ? 'console-link' : 'console-action'} to={'/incidents/' + encodeURIComponent(inc.id)}>
        {index ? 'Evidence' : 'Investigate'} {inc.evidenceCount != null && '(' + inc.evidenceCount + ')'} <ArrowRight size={14}/>
      </Link>
    </article>)}
  </section>;
}
