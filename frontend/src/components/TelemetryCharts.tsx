import { useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { AnalyticsOverview, EventEnvelope } from '../types';

const intervals: Record<string, string> = { '15m': '1 min', '1h': '5 min', '6h': '30 min', '24h': '2 hr' };
const axis = { stroke: 'var(--color-text-muted)', fontSize: 11, tickLine: false, axisLine: false };
const percentiles = [
  ['p50', 'var(--chart-baseline)'], ['p95', 'var(--chart-ink)'], ['p99', 'var(--chart-blue)'],
] as const;
const shortTime = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const fullTime = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });
const tooltipValue = (value: number) => Number.isFinite(value) ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value) : '—';

function bucketTime(label: string, full = false) {
  const timestamp = label.includes('T') ? Date.parse(label) : NaN;
  return Number.isFinite(timestamp) ? (full ? fullTime : shortTime).format(timestamp) : label;
}

export function RuntimeTrace({ readings, metric = 'latencyMs' }: {
  readings: Pick<EventEnvelope, 'attributes' | 'occurredAt'>[];
  metric?: 'latencyMs' | 'heapUsedMiB';
}) {
  const points = readings.slice(0, 36).reverse().flatMap(row => {
    const time = Date.parse(row.occurredAt);
    const reading: unknown = row.attributes?.[metric];
    return Number.isFinite(time) ? [{
      time, value: typeof reading === 'number' && Number.isFinite(reading) && reading >= 0 ? reading : null,
    }] : [];
  });
  const count = points.filter(point => point.value !== null).length;
  if (count < 2) return null;
  const name = metric === 'latencyMs' ? 'Database latency' : 'Heap used';
  const color = metric === 'latencyMs' ? 'var(--chart-teal)' : 'var(--chart-blue)';
  const unit = metric === 'latencyMs' ? ' ms' : ' MiB';
  return <figure className="runtime-trace">
    <figcaption>{count} samples</figcaption>
    <div>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <LineChart data={points} title={name} margin={{ top: 5, bottom: 5, left: 4, right: 6 }}>
          <XAxis dataKey="time" type="number" domain={['dataMin', 'dataMax']} hide />
          <YAxis domain={['dataMin', 'dataMax']} hide />
          <Tooltip labelFormatter={time => fullTime.format(Number(time))} formatter={value => tooltipValue(Number(value)) + unit} />
          <Line dataKey="value" name={name} stroke={color} strokeWidth={2} dot={{ r: 1.5, fill: color }}
            activeDot={{ r: 4 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  </figure>;
}

function Panel({ title, detail, empty, action, children }: {
  title: string; detail: ReactNode; empty?: string; action?: ReactNode; children: ReactNode;
}) {
  return <section className="console-panel telemetry-panel">
    <div className="console-panel-heading">
      <div>
        <h2>{title}</h2>
        <div className="telemetry-detail">{detail}</div>
      </div>
      {action}
    </div>
    {empty ? <p className="telemetry-empty">{empty}</p> : <div className="telemetry-plot">{children}</div>}
  </section>;
}

function Counts({ rows, field, label, color }: {
  rows: AnalyticsOverview['timeSeriesVolume'] | AnalyticsOverview['incidentFrequencyByDay'];
  field: 'events' | 'errors' | 'incidents'; label: string; color: string;
}) {
  return <ResponsiveContainer width="100%" height="100%" minWidth={0}>
    <BarChart data={rows} margin={{ right: 8, top: 8, bottom: 2 }} title={label} accessibilityLayer>
      <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="0" />
      <XAxis {...axis} dataKey={field === 'incidents' ? 'day' : row => row.bucketStart ?? row.time}
        tickFormatter={bucketTimeLabel} interval="preserveStartEnd" minTickGap={18} />
      <YAxis {...axis} allowDecimals={false} width={32} />
      <Tooltip cursor={{ fill: 'var(--color-raised)' }} labelFormatter={value => bucketTime(String(value), true)} />
      <Bar dataKey={field} name={label} fill={color} radius={0} maxBarSize={30} isAnimationActive={false} />
    </BarChart>
  </ResponsiveContainer>;
}

function bucketTimeLabel(value: string) {
  return bucketTime(value);
}

export function TelemetryCharts({ data, range, variant = 'analytics' }: {
  data?: AnalyticsOverview; range: string; variant?: 'dashboard' | 'analytics';
}) {
  const [countField, setCountField] = useState<'events' | 'errors'>('events');
  const volume = data?.timeSeriesVolume ?? [];
  const days = data?.incidentFrequencyByDay ?? [];
  const events = volume.reduce((sum, row) => sum + row.events, 0);
  const errors = volume.reduce((sum, row) => sum + row.errors, 0);
  const latency = (data?.timeSeriesLatency ?? []).map(row => ({
    ...row,
    p50: row.samples === 0 ? null : row.p50,
    p95: row.samples === 0 ? null : row.p95,
    p99: row.samples === 0 ? null : row.p99,
  }));
  const populated = latency.filter(row => row.p50 != null);
  const interval = intervals[range];
  const noEvents = volume.length ? 'No events in this window.' : 'Event totals unavailable.';
  const latencyPanel = <Panel title="Request latency" detail={<>
    {percentiles.map(([key, color]) => <span key={key} className="telemetry-key">
      <span style={{ background: color }} aria-hidden="true" />{key.toUpperCase()}
    </span>)}
    <span>{populated.length === 1 ? 'One interval with readings' : interval + ' intervals'}</span>
  </>} empty={populated.length ? undefined : 'No latency readings in this window.'}>
    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
      <LineChart data={latency} margin={{ right: 12, top: 10, bottom: 2 }} title="Latency percentiles" accessibilityLayer>
        <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="0" />
        <XAxis {...axis} dataKey={row => row.bucketStart ?? row.time} tickFormatter={bucketTimeLabel}
          interval="preserveStartEnd" minTickGap={20} padding={{ left: 6, right: 6 }} />
        <YAxis {...axis} width={48} unit="ms" />
        <Tooltip labelFormatter={value => bucketTime(String(value), true)} formatter={value => tooltipValue(Number(value)) + ' ms'} />
        {percentiles.map(([key, color], i) => <Line key={key} dataKey={key} name={key.toUpperCase()}
          stroke={color} strokeWidth={2} strokeDasharray={i === 0 ? '5 4' : i === 2 ? '2 4' : undefined}
          dot={{ r: populated.length === 1 ? 4 : 2, strokeWidth: 1, stroke: 'var(--color-surface)', fill: color }}
          activeDot={{ r: 5 }} isAnimationActive={false} />)}
      </LineChart>
    </ResponsiveContainer>
  </Panel>;

  const volumeDetail = volume.length ? events.toLocaleString() + ' events · ' + interval + ' intervals' : range;
  if (variant === 'dashboard') {
    const showingErrors = countField === 'errors';
    return <div className="overview-charts">
      {latencyPanel}
      <Panel title="Event volume" detail={showingErrors ? errors.toLocaleString() + ' errors · ' + interval + ' intervals' : volumeDetail}
        action={<div role="group" aria-label="Volume series" className="range-control range-small">
          <button type="button" aria-pressed={!showingErrors} onClick={() => setCountField('events')}>Events</button>
          <button type="button" aria-pressed={showingErrors} onClick={() => setCountField('errors')}>Errors</button>
        </div>}
        empty={!events ? noEvents : showingErrors && !errors ? 'No errors across ' + events.toLocaleString() + ' events.' : undefined}>
        <Counts rows={volume} field={countField} label={showingErrors ? 'Errors' : 'Events'}
          color={showingErrors ? 'var(--chart-coral)' : 'var(--chart-teal)'} />
      </Panel>
    </div>;
  }
  return <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
    <Panel title="Event volume" detail={volumeDetail} empty={events ? undefined : noEvents}>
      <Counts rows={volume} field="events" label="Events" color="var(--chart-teal)" />
    </Panel>
    {latencyPanel}
    <Panel title="Errors" detail={'ERROR and CRITICAL · ' + range}
      empty={!events ? noEvents : !errors ? 'No errors across ' + events.toLocaleString() + ' events.' : undefined}>
      <Counts rows={volume} field="errors" label="Errors" color="var(--chart-coral)" />
    </Panel>
    <Panel title="Incident frequency" detail="Incidents opened · last 7 days"
      empty={!days.length ? 'Incident history unavailable.' : days.some(row => row.incidents > 0) ? undefined : 'No incidents opened in the last 7 days.'}>
      <Counts rows={days} field="incidents" label="Incidents" color="var(--chart-teal)" />
    </Panel>
  </div>;
}

