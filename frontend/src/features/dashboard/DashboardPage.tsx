import { useState, type ReactNode } from 'react';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { Activity, ArrowRight, ArrowUpRight, Database, Gauge, RefreshCw } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { QueryError } from '../../components/QueryError';
import { RuntimeTrace, TelemetryCharts } from '../../components/TelemetryCharts';
import { usePermission } from '../../hooks/useAccess';
import { useRealtimeStream } from '../../hooks/useRealtimeStream';
import { api } from '../../services/api';
import { formatLatency } from '../../services/formatLatency';

const windows = ['15m', '1h', '6h', '24h'] as const;
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' });
const streamLabels = { CONNECTED: 'Stream connected', CONNECTING: 'Connecting to stream', DISCONNECTED: 'Stream disconnected' };

function timeLabel(value: string | number) {
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.getTime()) ? 'Unavailable' : clock.format(timestamp);
}

function Feed<T>({ query, resource, children }: {
  query: UseQueryResult<T>; resource: string; children: ReactNode;
}) {
  if (query.isPending) return <p role="status" className="console-empty">Loading {resource}…</p>;
  if (query.isError && query.data === undefined) {
    return <QueryError resource={resource} retry={() => void query.refetch()} />;
  }
  return <>
    {query.isError && <p role="status" className="console-notice">Refresh failed. Showing the last available {resource}.</p>}
    {children}
  </>;
}

function Metric({ label, value, detail, warning = false }: {
  label: string; value: ReactNode; detail: ReactNode; warning?: boolean;
}) {
  return <div className="overview-metric">
    <dt>{label}</dt>
    <dd>
      <span className={warning ? 'overview-value text-critical' : 'overview-value'}>{value}</span>
      <small>{detail}</small>
    </dd>
  </div>;
}

function Panel({ title, href, action, children }: {
  title: string; href?: string; action?: string; children: ReactNode;
}) {
  return <section className="console-panel">
    <div className="console-panel-heading">
      <h2>{title}</h2>
      {href && <Link className="console-link" to={href}>{action}<ArrowRight size={14} aria-hidden="true" /></Link>}
    </div>
    {children}
  </section>;
}

function reading(value: unknown, unit: string) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? number.format(value) + ' ' + unit : '—';
}

export function DashboardPage() {
  const canOperate = usePermission('OPERATE');
  const [params, setParams] = useSearchParams();
  const [pausedEvents, setPausedEvents] = useState<ReturnType<typeof useRealtimeStream>['recentEvents'] | null>(null);
  const { recentEvents, status } = useRealtimeStream();
  const timeRange = windows.find(window => window === params.get('window')) ?? '1h';

  const runtime = useQuery({
    queryKey: ['events', 'runtime-sample'],
    queryFn: () => api.getEvents({ service: 'sentineliq-backend', eventType: 'runtime_sample', size: 36 }),
    refetchInterval: 5000,
  });
  const overview = useQuery({
    queryKey: ['analytics', timeRange],
    queryFn: ({ signal }) => api.getAnalyticsOverview(timeRange, signal),
    refetchInterval: 10000,
  });
  const incidentFeed = useQuery({
    queryKey: ['incidents', 'recent'],
    queryFn: () => api.getIncidents({ size: 4 }),
    refetchInterval: 12000,
  });
  const anomalyFeed = useQuery({
    queryKey: ['anomalies', 'recent'],
    queryFn: () => api.getAnomalies(0, 5),
    refetchInterval: 12000,
  });
  const serviceFeed = useQuery({
    queryKey: ['services'],
    queryFn: api.getServices,
    refetchInterval: 15000,
  });

  const analytics = overview.data;
  const readings = runtime.data?.content ?? [];
  const sample = readings[0];
  const sampleIsLate = sample && Math.max(Date.now(), runtime.dataUpdatedAt) - Date.parse(sample.occurredAt) >= 30000;
  const incidents = incidentFeed.data?.content ?? [];
  const anomalies = anomalyFeed.data?.content ?? [];
  const services = serviceFeed.data ?? [];
  const events = analytics?.timeSeriesVolume?.reduce((sum, bucket) => sum + bucket.events, 0);
  const errors = analytics?.timeSeriesVolume?.reduce((sum, bucket) => sum + bucket.errors, 0);
  const critical = analytics?.criticalIncidentsCount ?? 0;
  const recent = recentEvents.slice(0, 5);
  const visibleEvents = pausedEvents ?? recent;
  const feeds = [overview, runtime, incidentFeed, anomalyFeed, serviceFeed];
  const refreshing = feeds.some(feed => feed.isFetching && !feed.isPending);
  const refresh = () => feeds.forEach(feed => { void feed.refetch({ cancelRefetch: false }); });

  return <div className="operations">
    <div className="operations-heading">
      <div>
        <h1>Operations overview</h1>
        <p className="operations-update">
          {overview.dataUpdatedAt ? <>Analytics updated at <time dateTime={new Date(overview.dataUpdatedAt).toISOString()}>{timeLabel(overview.dataUpdatedAt)}</time></> : 'Waiting for analytics'}
        </p>
      </div>
      <div className="operations-actions">
        <div role="group" aria-label="Dashboard time window" className="range-control">
          {windows.map(window => <button key={window} type="button" aria-pressed={timeRange === window}
            onClick={() => setParams(current => {
              const next = new URLSearchParams(current);
              next.set('window', window);
              return next;
            }, { preventScrollReset: true })}>{window}</button>)}
        </div>
        <button type="button" className="console-icon-button" disabled={refreshing} onClick={refresh}
          aria-label="Refresh dashboard" title="Refresh dashboard"><RefreshCw size={16} aria-hidden="true" /></button>
        {canOperate && <Link to="/simulator" className="console-action">Open simulator <ArrowUpRight size={15} aria-hidden="true" /></Link>}
      </div>
    </div>

    {critical > 0 && <div className="operations-alert">
      <span><strong>{critical} critical {critical === 1 ? 'incident' : 'incidents'}</strong> awaiting resolution</span>
      <Link className="console-link" to="/incidents">Incident queue <ArrowRight size={14} aria-hidden="true" /></Link>
    </div>}

    <Feed query={overview} resource="analytics">
      <dl className="overview-metrics">
        <Metric label="Events in window" value={events?.toLocaleString() ?? '—'} detail={timeRange + ' selected'} />
        <Metric label="Active incidents" value={analytics?.activeIncidentsCount ?? '—'}
          detail={critical ? critical + ' critical' : 'Across all services'} warning={critical > 0} />
        <Metric label="P95 latency" value={analytics?.latencySamples ? formatLatency(analytics.p95LatencyMs) : '—'}
          detail={analytics?.latencySamples ? analytics.latencySamples.toLocaleString() + ' latency samples' : 'No latency samples'} />
        <Metric label="Error rate" value={events && analytics ? number.format(analytics.errorRatePercent) + '%' : '—'}
          detail={events ? (errors ?? 0).toLocaleString() + ' error or critical events' : 'No events in window'}
          warning={Boolean(errors)} />
      </dl>
      <TelemetryCharts data={analytics} range={timeRange} variant="dashboard" />
    </Feed>

    <Panel title="Recent incidents" href="/incidents" action="View all incidents">
      <Feed query={incidentFeed} resource="recent incidents">
        {incidents.length ? <div className="incident-table-scroll">
          <table className="overview-incidents-table" aria-label="Recent incidents">
            <thead><tr>
              <th scope="col">Incident</th>
              <th scope="col">Severity</th>
              <th scope="col">Status</th>
              <th scope="col">Affected services</th>
            </tr></thead>
            <tbody>{incidents.map(incident => <tr key={incident.id}>
              <td><Link to={'/incidents/' + encodeURIComponent(incident.id)}>{incident.title}</Link></td>
              <td><span className={'overview-severity overview-severity-' + incident.severity.toLowerCase()}>
                {incident.severity === 'WARN' ? 'Warning' : incident.severity.charAt(0) + incident.severity.slice(1).toLowerCase()}
              </span></td>
              <td>{incident.status.replace(/_/g, ' ')}</td>
              <td>{incident.affectedServices.join(', ') || 'No services linked'}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p className="console-empty">No recent incidents.</p>}
      </Feed>
    </Panel>

    <section className="runtime-overview" aria-labelledby="runtime-title">
      <div className="runtime-heading">
        <h2 id="runtime-title"><Activity size={17} aria-hidden="true" /> Backend runtime</h2>
        {sample && <span className={sampleIsLate ? 'text-warning' : undefined}>
              {sampleIsLate ? 'No new sample in 30 seconds. Last sampled ' : 'Sampled '}
          <time dateTime={sample.occurredAt}>{timeLabel(sample.occurredAt)}</time>
        </span>}
      </div>
      <Feed query={runtime} resource="runtime readings">
        {sample ? <div className="runtime-readings">
          <div className="runtime-reading">
            <div><Database size={15} aria-hidden="true" /> Database probe</div>
            <strong>{reading(sample.attributes?.latencyMs, 'ms')}</strong>
            <RuntimeTrace readings={readings} />
          </div>
          <div className="runtime-reading">
            <div><Gauge size={15} aria-hidden="true" /> JVM heap used</div>
            <strong>{reading(sample.attributes?.heapUsedMiB, 'MiB')}</strong>
            <RuntimeTrace readings={readings} metric="heapUsedMiB" />
          </div>
        </div> : <p className="console-empty">Waiting for the first runtime sample.</p>}
      </Feed>
    </section>

    <div className="operations-grid">
      <Panel title="Recent anomalies" href="/anomalies" action="All anomalies">
        <Feed query={anomalyFeed} resource="recent anomalies">
          {anomalies.length ? <ul className="console-rows">{anomalies.map(anomaly => <li key={anomaly.id} className="console-row">
            <div><strong>{anomaly.service}</strong><small>{anomaly.metric} · baseline {number.format(anomaly.baseline)}</small></div>
            <span className="row-status text-warning">{number.format(anomaly.observed)}</span>
          </li>)}</ul> : <p className="console-empty">No recent anomalies.</p>}
        </Feed>
      </Panel>

      <Panel title="Service health" href="/services" action="Service catalog">
        <Feed query={serviceFeed} resource="services">
          {services.length ? <ul className="console-rows">{services.slice(0, 5).map(service => <li key={service.id}>
            <Link className="console-row" to={'/services/' + encodeURIComponent(service.name)}>
              <div><strong>{service.name}</strong><small>{service.tier}</small></div>
              <span className={'row-status ' + (service.healthStatus === 'HEALTHY' ? 'text-success' : service.healthStatus === 'DEGRADED' ? 'text-warning' : 'text-critical')}>
                {service.healthStatus.toLowerCase()}
              </span>
            </Link>
          </li>)}</ul> : <p className="console-empty">No services in the catalog.</p>}
        </Feed>
      </Panel>

      <Panel title="Event stream" href="/events" action="Event explorer">
        <div className="stream-controls">
          <span><i className={status === 'CONNECTED' ? 'bg-success' : 'bg-warning'} aria-hidden="true" />{streamLabels[status]}</span>
          <button className="console-link" type="button" onClick={() => setPausedEvents(pausedEvents ? null : recent)}>
            {pausedEvents ? 'Resume feed' : 'Pause feed'}
          </button>
        </div>
        {visibleEvents.length ? <ul className="console-rows">
          {visibleEvents.map(event => <li className="console-row event-slide-in" key={event.messageId}>
            <div>
              <strong>{event.type.replace(/_/g, ' ').toLowerCase().replace(/^\w/, letter => letter.toUpperCase())}</strong>
              <small>{[event.payload.service, event.payload.title, event.payload.message]
                .find((value): value is string => typeof value === 'string' && value.length > 0) ?? event.eventId}</small>
            </div>
            <time className="row-status text-text-muted" dateTime={event.timestamp}>{timeLabel(event.timestamp)}</time>
          </li>)}
        </ul> : <p className="console-empty">{pausedEvents ? 'Feed paused.' : 'Waiting for events in this session.'}</p>}
      </Panel>
    </div>
  </div>;
}

