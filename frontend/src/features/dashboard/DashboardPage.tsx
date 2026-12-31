import { CheckoutReplay } from './CheckoutReplay';
import { Triage } from './Triage';
import { measurement, metricName, Signal } from '../../components/Signals';
import { useState, type ReactNode } from 'react';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { Activity, Database, Gauge, RefreshCw } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { QueryError } from '../../components/QueryError';
import { countTotal, RuntimeTrace, TelemetryCharts } from '../../components/TelemetryCharts';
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
      {href && <Link className="console-link" to={href}>{action}</Link>}
    </div>
    {children}
  </section>;
}

function reading(value: unknown, unit: string) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? number.format(value) + ' ' + unit : '—';
}

export function DashboardPage() {
  const portfolioDemo = typeof document !== 'undefined' && document.documentElement.hasAttribute('data-portfolio-demo');
  const canOperate = usePermission('OPERATE');
  const [params, setParams] = useSearchParams();
  const [pausedEvents, setPausedEvents] = useState<ReturnType<typeof useRealtimeStream>['recentEvents'] | null>(null);
  const { recentEvents, status, reconnecting, lastGap } = useRealtimeStream();
  const timeRange = windows.find(window => window === params.get('window')) ?? '1h';

  const sampleEvents = useQuery({
    enabled: portfolioDemo, queryKey: ['events', 'demo-recent'],
    queryFn: () => api.getEvents({size: 4}), refetchInterval: 5000,
  });
  const runtime = useQuery({
    enabled: !portfolioDemo,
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
    queryKey: ['incidents', 'priority'],
    queryFn: () => api.getIncidents({ active: true, size: 3 }),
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

  const health = useQuery({
    enabled: canOperate, queryKey: ['system-health'], queryFn: api.getSystemHealth, refetchInterval: 15000,
  });
  const analytics = overview.data;
  const readings = (runtime.data?.content ?? []).filter(row =>
    row.source === 'runtime-probe' && row.service === 'sentineliq-backend' &&
    row.eventType === 'runtime_sample' && Number.isFinite(Date.parse(row.occurredAt)));
  const sample = readings[0];
  const sampleIsLate = sample && Math.max(Date.now(), runtime.dataUpdatedAt) - Date.parse(sample.occurredAt) >= 30000;
  const incidents = incidentFeed.data?.content ?? [];
  const anomalies = anomalyFeed.data?.content ?? [];
  const services = serviceFeed.data ?? [];
  const events = countTotal(analytics?.timeSeriesVolume, 'events');
  const errors = countTotal(analytics?.timeSeriesVolume, 'errors');
  const stale = status !== 'CONNECTED' || [incidentFeed, serviceFeed, ...(canOperate ? [health] : [])]
    .some(feed => feed.isError || (!!feed.dataUpdatedAt && Date.now() - feed.dataUpdatedAt > 45000));
  const recent = recentEvents.slice(0, 5);
  const visibleEvents = pausedEvents ?? recent;
  const feeds = [overview, runtime, incidentFeed, anomalyFeed, serviceFeed, ...(canOperate ? [health] : [])];
  const refreshing = feeds.some(feed => feed.isFetching && !feed.isPending);
  const refresh = () => feeds.forEach(feed => { void feed.refetch({ cancelRefetch: false }); });

  return <div className="operations">
    <div className="operations-heading">
      <div>
        <h1>Operations overview</h1>
        <p className="operations-update">
          {overview.dataUpdatedAt ? <>{overview.isError || Date.now() - overview.dataUpdatedAt > 30000 ? 'Stale analytics, last updated' : 'Analytics updated'} <time dateTime={new Date(overview.dataUpdatedAt).toISOString()}>{timeLabel(overview.dataUpdatedAt)}</time></> : 'Waiting for analytics'}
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
        {canOperate && <Link to="/simulator" className="console-action">Simulator</Link>}
      </div>
    </div>

    {status !== 'CONNECTED' && <div className="stream-notice" role="status">
      <span><strong>{status === 'DISCONNECTED' ? 'Live telemetry disconnected.' : reconnecting ? 'Reconnecting to live telemetry.' : 'Connecting to live telemetry.'}</strong>{' '}
        Available readings remain visible while the console refreshes.</span>
    </div>}

    <Feed query={incidentFeed} resource="active incidents">
      <Triage incidents={incidents} total={incidentFeed.data?.totalElements ?? 0} services={serviceFeed.data}
        health={health.data} canOperate={canOperate} stale={stale}/>
    </Feed>

    <Feed query={overview} resource="analytics">
      {analytics && !overview.isError && !incidents.length &&
        (portfolioDemo || (analytics.timeSeriesLatency ?? []).filter(row => (row.samples ?? 0) > 0).length < 2) &&
        <CheckoutReplay />}
      <dl className="overview-metrics">
        <Metric label="Throughput" value={reading(analytics?.liveEventRateRps, 'events/s')}
          detail={'Last minute, ' + (events?.toLocaleString() ?? '—') + ' in ' + timeRange} />
        {(['p95LatencyMs', 'p99LatencyMs'] as const).map((key, i) =>
          <Metric key={key} label={i ? 'P99 latency' : 'P95 latency'} value={analytics?.latencySamples ? formatLatency(analytics[key]) : '—'}
            detail={analytics?.latencySamples ? (i ? 'Slowest 1% boundary' : analytics.latencySamples.toLocaleString() + ' latency samples') : 'No latency samples'} />)}
        <Metric label="Error rate" value={events && analytics && errors !== undefined && Number.isFinite(analytics.errorRatePercent) ? number.format(analytics.errorRatePercent) + '%' : '—'}
          detail={events === undefined || errors === undefined ? 'Totals unavailable' : events ? errors.toLocaleString() + ' error or critical events' : 'No events in window'}
          warning={Boolean(errors)} />
      </dl>
      {events === 0 && !overview.isError && <div className="window-help">
        <span>No events recorded in the last {timeRange}.</span>
        {timeRange !== '24h' ? <button type="button" className="console-link" onClick={() => setParams(current => {
          const next = new URLSearchParams(current)
          next.set('window','24h')
          return next
        }, {preventScrollReset:true})}>Check the last 24 hours</button> :
        <Link className="console-link" to="/services">Check monitored services</Link>}
      </div>}
      <TelemetryCharts key={timeRange} data={analytics} range={timeRange} variant="dashboard" />
    </Feed>

    <div className="operations-grid">
      <Panel title="Recent anomalies" href="/anomalies" action="All anomalies">
        <Feed query={anomalyFeed} resource="recent anomalies">
          {anomalies.length ? <ul className="console-rows">{anomalies.map(anomaly => <li key={anomaly.id}><Link className="console-row" to={'/anomalies?id=' + encodeURIComponent(anomaly.id)}>
            <div><strong>{anomaly.service}</strong><small>{metricName(anomaly.metric)}, baseline {measurement(anomaly.metric, anomaly.baseline)}, {timeLabel(anomaly.windowEnd)}</small></div>
            <span className="row-status text-warning">{measurement(anomaly.metric, anomaly.observed)}</span></Link>
          </li>)}</ul> : <div className="console-empty">No recent anomalies.
            {canOperate && <p><Link className="console-link" to="/simulator">Simulate a checkout outage</Link> to compare payment latency with its baseline.</p>}
          </div>}
        </Feed>
      </Panel>

      <Panel title="Service health" href="/services" action="Service catalog">
        <Feed query={serviceFeed} resource="services">
          {services.length ? <ul className="console-rows">{[...services].sort((a,b) => b.activeIncidentsCount - a.activeIncidentsCount ||
            Number(a.healthStatus === 'HEALTHY') - Number(b.healthStatus === 'HEALTHY')).slice(0, 5).map(service => <li key={service.id}>
            <Link className="console-row" to={'/services/' + encodeURIComponent(service.name)}>
              <div><strong>{service.name}</strong><small>{service.tier}</small></div>
              <Signal value={service.healthStatus}/>
            </Link>
          </li>)}</ul> : <p className="console-empty">No services in the catalog.</p>}
        </Feed>
      </Panel>

    </div>
    {portfolioDemo ? <Panel title="Latest simulated events" href="/events" action="Event explorer">
      <Feed query={sampleEvents} resource="sample events">
        {sampleEvents.data?.content.length ? <ul className="console-rows">
          {sampleEvents.data.content.map(event => <li key={event.eventId}>
            <div className="console-row"><strong>{event.service}</strong>
              <span>{event.eventType.replaceAll('_', ' ')}</span>
              <time dateTime={event.occurredAt}>{timeLabel(event.occurredAt)}</time>
            </div>
          </li>)}
        </ul> : <Link to="/simulator" className="console-link">Generate sample traffic</Link>}
      </Feed>
    </Panel> : <div className="operations-grid">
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

      <Panel title="Event stream" href="/events" action="Event explorer">
        <div className="stream-controls">
          <span><i className={status === 'CONNECTED' ? 'bg-success' : 'bg-warning'} aria-hidden="true" />{streamLabels[status]}</span>
          <button className="console-link" type="button" onClick={() => setPausedEvents(pausedEvents ? null : recent)}>
            {pausedEvents ? 'Resume feed' : 'Pause feed'}
          </button>
        </div>
        {lastGap && <p className="console-notice">Reconnected at {timeLabel(lastGap)}. Missed messages are not replayed. Check the event explorer.</p>}
        {visibleEvents.length ? <ul className="console-rows">
          {visibleEvents.map(event => <li className="console-row" key={event.messageId}>
            <div>
              <strong>{event.type.replace(/_/g, ' ').toLowerCase().replace(/^\w/, letter => letter.toUpperCase())}</strong>
              <small>{[event.payload.service, event.payload.title, event.payload.message]
                .find((value): value is string => typeof value === 'string' && value.length > 0) ?? event.eventId}</small>
            </div>
            <time className="row-status text-text-muted" dateTime={event.timestamp}>{timeLabel(event.timestamp)}</time>
          </li>)}
        </ul> : <p className="console-empty">{pausedEvents ? 'Feed paused.' : 'Waiting for events in this session.'}</p>}
      </Panel>
    </div>}
  </div>;
}

