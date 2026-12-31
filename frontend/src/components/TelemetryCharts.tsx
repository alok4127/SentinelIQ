import { memo, useEffect, useState, type ReactNode } from 'react';
import { ReferenceLine, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { AnalyticsOverview, EventEnvelope } from '../types';

const intervals: Record<string, string> = { '15m': '1 min', '1h': '5 min', '6h': '30 min', '24h': '2 hr' };
const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
const durationTicks = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 3 });
function durationTick(n: number) {
  if (n >= 1000000) return compact.format(n / 1000) + ' s';
  if (n >= 1000) return durationTicks.format(n / 1000) + ' s';
  if (n > 0 && n < 1) return durationTicks.format(n * 1000) + ' µs';
  return durationTicks.format(n) + ' ms';
}
const axis = { stroke: 'var(--color-text-muted)', fontSize: 11, tickLine: false, axisLine: false };
const percentiles = [
  ['p50', 'var(--chart-baseline)'], ['p95', 'var(--chart-ink)'], ['p99', 'var(--chart-blue)'],
] as const;
const shortTime = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const fullTime = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });
const tooltipValue = (value: number) => Number.isFinite(value) ? value > 0 && value < 0.01 ? '<0.01' : new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value) : '—';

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

type CountSeries =
  | { field: 'incidents'; rows: AnalyticsOverview['incidentFrequencyByDay'] }
  | { field: 'events' | 'errors'; rows: AnalyticsOverview['timeSeriesVolume'] };

function Counts({ rows, field, label, color, marker }: CountSeries & {
  marker?: string; label: string; color: string;
}) {
  // Use the same bucket key for the axis, pinned interval and synced latency chart.
  const points = field === 'incidents'
    ? rows.map(row => ({ bucket: row.day, count: row.incidents }))
    : rows.map(row => ({ bucket: row.bucketStart ?? row.time, count: row[field] }));
  return <ResponsiveContainer width="100%" height="100%" minWidth={0}>
    <BarChart syncId={field === 'incidents' ? undefined : 'signals'} syncMethod="value" data={points} margin={{ right: 8, top: 8, bottom: 2 }} title={label} accessibilityLayer>
      <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="0" />
      <XAxis {...axis} dataKey="bucket"
        tickFormatter={bucketTimeLabel} interval="preserveStartEnd" minTickGap={18} />
      <YAxis {...axis} allowDecimals={false} width={48} tickFormatter={n => compact.format(n)} />
      <Tooltip isAnimationActive={false} cursor={{ fill: 'var(--color-raised)' }} labelFormatter={value => bucketTime(String(value), true)} />
      {marker && <ReferenceLine x={marker} stroke="var(--chart-ink)" strokeWidth={2}/>}
      <Bar dataKey="count" name={label} fill={color} radius={0} maxBarSize={30} isAnimationActive={false} />
    </BarChart>
  </ResponsiveContainer>;
}

function bucketTimeLabel(value: string) {
  return bucketTime(value);
}

export function countTotal(rows: AnalyticsOverview['timeSeriesVolume'] | undefined, key: 'events' | 'errors') {
  if (!rows?.length || rows.some(row => !Number.isSafeInteger(row[key]) || row[key] < 0)) return undefined;
  return rows.reduce((sum, row) => sum + row[key], 0);
}

export const TelemetryCharts = memo(function TelemetryCharts({ data: latest, range, variant = 'analytics' }: {
  data?: AnalyticsOverview; range: string; variant?: 'dashboard' | 'analytics';
}) {
  const [countField, setCountField] = useState<'events' | 'errors'>('events');
  const [cursor, select] = useState<string>();
  const [snapshot, setSnapshot] = useState<AnalyticsOverview>();
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const data = snapshot ?? latest;
  const allVolume = data?.timeSeriesVolume ?? [];
  const stamp = (row: { bucketStart?: string; time: string }) => row.bucketStart ?? row.time;
  const days = data?.incidentFrequencyByDay ?? [];
  const events = countTotal(allVolume, 'events');
  const errors = countTotal(allVolume, 'errors');
  const allLatency = (data?.timeSeriesLatency ?? []).map(row => ({
    ...row,
    p50: (row.samples ?? 0) > 0 && Number.isFinite(row.p50) && (row.p50 ?? -1) >= 0 ? row.p50 : null,
    p95: (row.samples ?? 0) > 0 && Number.isFinite(row.p95) && (row.p95 ?? -1) >= 0 ? row.p95 : null,
    p99: (row.samples ?? 0) > 0 && Number.isFinite(row.p99) && (row.p99 ?? -1) >= 0 ? row.p99 : null,
  }));
  const hasReading = (row: typeof allLatency[number]) => row.p50 != null || row.p95 != null || row.p99 != null;
  const populated = allLatency.filter(hasReading);
  const times = [...new Set([...allVolume.map(stamp), ...allLatency.map(stamp)])];
  // The API uses ISO instants with variable fractional precision. Keep legacy time-only labels in source order.
  if (times.every(t => t.includes('T') && Number.isFinite(Date.parse(t)))) {
    times.sort((a,b) => Date.parse(a) - Date.parse(b));
  }
  const volumes = new Map(allVolume.map(row => [stamp(row), row]));
  const readings = new Map(allLatency.map(row => [stamp(row), row]));
  const busy = times.filter(t => (volumes.get(t)?.events ?? 0) > 0 || (readings.has(t) && hasReading(readings.get(t)!)));
  const focused = times.slice(times.indexOf(busy[0]), times.indexOf(busy[busy.length - 1]) + 1);
  const zoomable = focused.length > 0 && focused.length < times.length;
  const visible = zoomable && !full ? focused : times;
  const volume = visible.map(time => volumes.get(time) ?? { time, events: NaN, errors: NaN });
  const latency = visible.map(time => readings.get(time) ?? { time, p50: null, p95: null, p99: null });
  const single = populated.length === 1 ? populated[0] : undefined;
  const interval = intervals[range];
  const noEvents = events !== undefined ? 'No events in this window.' : 'Event totals unavailable.';
  const marker = cursor && visible.includes(cursor) ? cursor : undefined;
  const at = marker ?? busy.at(-1) ?? times.at(-1);
  const rawCount = at ? volumes.get(at)?.events : undefined;
  const eventCount = rawCount != null && Number.isSafeInteger(rawCount) && rawCount >= 0 ? rawCount : undefined;
  const p95 = at ? readings.get(at)?.p95 : null;
  const top = allVolume.reduce((max, row) =>
    Number.isSafeInteger(row.events) && row.events > max ? row.events : max, 1);
  const [replaying, setReplaying] = useState(false);
  const peak = populated.reduce<typeof populated[number] | undefined>((best,row) =>
    row.p95 != null && (best?.p95 == null || row.p95 > best.p95) ? row : best, undefined);
  const nextTime = cursor ? times[times.indexOf(cursor)+1] : undefined;
  useEffect(() => {
    if (!replaying) return;
    const allowed = matchMedia('(min-width:1024px) and (prefers-reduced-motion:no-preference)');
    const stop = () => setReplaying(false);
    if (!nextTime || !allowed.matches || document.documentElement.classList.contains('reduced-motion')) {
      stop();
      return;
    }
    allowed.addEventListener('change',stop);
    const timer = window.setTimeout(() => select(nextTime), 640);
    return () => { window.clearTimeout(timer); allowed.removeEventListener('change',stop); };
  }, [nextTime, replaying]);
  function inspect(i:number) {
    setReplaying(false);
    if (!snapshot) setSnapshot(latest);
    setFull(true);
    select(times[i]);
  }
  const strip = at && times.length>1 && <div className="signal-strip">
    <div className="signal-caption">
      <strong>{marker?'Pinned interval':busy.length?'Latest activity':'Latest interval'}</strong>
      <span>{bucketTime(at,true)}</span>
      <span>{eventCount?.toLocaleString()??'—'} events</span>
      <span>P95 {p95==null?'—':tooltipValue(p95)+' ms'}</span>
      {!marker&&<span className="inspect-hint">Drag or use arrow keys to inspect</span>}
      {marker&&<button onClick={()=>{setReplaying(false);select(undefined);setSnapshot(undefined);setFull(false)}}>Back to live</button>}
    </div>
    <label title="Drag to freeze and inspect an interval">
      <span className="signal-bars" aria-hidden="true">
        {times.map((time,i) => {
          const events = volumes.get(time)?.events;
          const valid = events != null && Number.isSafeInteger(events) && events >= 0;
          return <i key={i} data-chosen={time === at} data-missing={!valid}
            style={{height:valid ? 100 * events / top + '%' : '0%', animationDelay:i * 34 + 'ms'}}/>;
        })}
      </span>
      <input aria-label="Inspect interval" type="range" min={0} max={times.length-1} value={times.indexOf(at)}
        aria-valuetext={bucketTime(at,true)+', '+(eventCount??'unknown')+' events, P95 '+(p95==null?'unavailable':p95+' milliseconds')}
        onChange={e=>inspect(Number(e.target.value))}/>
    </label>
  </div>;
  const controls = <div className="chart-tools">
    <span>{interval} intervals, {visible.length} of {times.length} shown, local time</span>
    {busy.length > 1 && <button type="button" className="interval-action interval-play"
      onClick={() => {
        if (replaying) {setReplaying(false);return;}
        inspect(nextTime && cursor ? times.indexOf(cursor) : times.indexOf(busy[0]));
        setReplaying(true);
      }}>{replaying ? 'Stop replay' : cursor && nextTime ? 'Play from here' : 'Replay window'}</button>}
    <details className="chart-options">
      <summary>Chart tools</summary>
      <div>
        {typeof document !== 'undefined' && document.fullscreenEnabled && <button type="button" className="focus-object" onClick={event=>{
          const panel = event.currentTarget.closest<HTMLElement>('.chart-section')
          if (!panel) return
          const action = document.fullscreenElement === panel ? document.exitFullscreen() : panel.requestFullscreen()
          action.catch(()=>panel.scrollIntoView({block:'center',behavior:'instant'}))
        }}><span>Focus charts</span><span>Exit focus</span></button>}
    {peak && <button type="button" className="interval-action"
      onClick={() => inspect(times.indexOf(stamp(peak)))}>Peak P95</button>}
    {zoomable && <button onClick={() => {setReplaying(false);setFull(!full); select(undefined)}}>{full ? 'Focus on activity' : 'Show full window'}</button>}
      </div>
    </details>
    <button aria-pressed={!!snapshot} onClick={() => {setReplaying(false);select(undefined);setSnapshot(snapshot ? undefined : latest)}}>{snapshot ? 'Resume charts' : 'Pause charts'}</button>
  </div>;
  const table = <details className="interval-table">
    <summary>Interval data and sample counts</summary>
    <p>Arrow keys inspect the charts. Times mark interval starts. A dash means no measurement.</p>
    <div tabIndex={0} role="region" aria-label="Telemetry intervals"><table>
      <thead><tr>{['Local time','Events','Errors','Samples','P50 (ms)','P95 (ms)','P99 (ms)'].map(h => <th scope="col" key={h}>{h}</th>)}</tr></thead>
      <tbody>{times.map(t => {
        const v = volumes.get(t), r = readings.get(t);
        return <tr key={t} data-active={marker===t}><th scope="row" title={t}>
          <span className="interval-plain">{bucketTime(t,true)}</span>
          <button type="button" className="interval-choice" aria-pressed={marker===t}
            onClick={e=>{inspect(times.indexOf(t));const slider=e.currentTarget.closest('.chart-section')?.querySelector<HTMLInputElement>('.signal-strip input');slider?.focus();slider?.scrollIntoView({block:'center',behavior:'instant'})}}>
            {bucketTime(t,true)}
          </button></th>
          {[v?.events,v?.errors,r?.samples,r?.p50,r?.p95,r?.p99].map((n,i) =>
            <td key={i}>{n != null && Number.isFinite(n) && n >= 0 ? n : '—'}</td>)}</tr>;
      })}</tbody>
    </table></div>
    {variant === 'analytics' && <p>Incidents by day, {days.map(d => d.day + ' ' + d.incidents).join(', ') || 'Unavailable'}</p>}
  </details>;
  const latencyPanel = <Panel title="Request latency" detail={<>
    {percentiles.map(([key, color]) => <button key={key} type="button" className="telemetry-key percentile"
      disabled={!populated.some(sample => sample[key] != null)}
      aria-pressed={focusKey === key} title={focusKey === key ? 'Compare all percentiles' : 'Highlight '+key.toUpperCase()}
      onClick={() => setFocusKey(focusKey === key ? null : key)}>
      <span style={{ background: color }} aria-hidden="true" />{key.toUpperCase()}
    </button>)}
    <span>{populated.length === 1 ? 'One interval with readings' : interval + ' intervals'}</span>
    {focusKey && <button className="clear-signal" type="button" onClick={()=>setFocusKey(null)}>Show all</button>}
  </>} empty={populated.length ? undefined : 'No latency readings in this window.'}>
    {single ? <div className="single-reading">
      <time title={stamp(single)}>{bucketTime(stamp(single), true)}, {single.samples} samples</time>
      <dl>{percentiles.map(([key]) => <div key={key} className={focusKey === key ? "selected-reading" : undefined}><dt>{key.toUpperCase()}</dt><dd>{single[key] == null ? '—' : tooltipValue(single[key]) + ' ms'}</dd></div>)}</dl>
      <p>Trend unavailable until a second interval has readings.</p>
    </div> : <ResponsiveContainer width="100%" height="100%" minWidth={0}>
      <LineChart syncId="signals" syncMethod="value" data={latency} margin={{ right: 12, top: 10, bottom: 2 }} title="Latency percentiles" accessibilityLayer>
        <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="0" />
        <XAxis {...axis} dataKey={row => row.bucketStart ?? row.time} tickFormatter={bucketTimeLabel}
          interval="preserveStartEnd" minTickGap={20} padding={{ left: 6, right: 6 }} />
        <YAxis {...axis} width={64} tickFormatter={durationTick} />
        <Tooltip isAnimationActive={false} cursor={{ stroke: 'var(--color-text-muted)', strokeDasharray: '4 3' }} labelFormatter={value => bucketTime(String(value), true)} formatter={value => tooltipValue(Number(value)) + ' ms'} />
        {marker && <ReferenceLine x={marker} stroke="var(--chart-ink)" strokeWidth={2} />}
        {percentiles.map(([key, color], i) => <Line key={key} dataKey={key} name={key.toUpperCase()}
          stroke={color} strokeWidth={focusKey === key ? 3.5 : 2}
          strokeOpacity={!focusKey || focusKey === key ? 1 : .32} strokeDasharray={i === 0 ? '5 4' : i === 2 ? '2 4' : undefined}
          dot={{ r: populated.length === 1 ? 4 : 2, strokeWidth: 1, stroke: 'var(--color-surface)', fill: color }}
          activeDot={{ r: 5 }} isAnimationActive={false} />)}
      </LineChart>
    </ResponsiveContainer>}
  </Panel>;

  const volumeDetail = events !== undefined ? events.toLocaleString() + ' events in ' + interval + ' intervals' : range;
  if (variant === 'dashboard') {
    const showingErrors = countField === 'errors';
    return <section className="chart-section">{controls}{strip}<div className="overview-charts">
      {latencyPanel}
      <Panel title="Event volume" detail={showingErrors && errors !== undefined ? errors.toLocaleString() + ' errors in ' + interval + ' intervals' : volumeDetail}
        action={<div role="group" aria-label="Volume series" className="range-control range-small">
          <button type="button" aria-pressed={!showingErrors} onClick={() => setCountField('events')}>Events</button>
          <button type="button" aria-pressed={showingErrors} onClick={() => setCountField('errors')}>Errors</button>
        </div>}
        empty={!events ? noEvents : showingErrors && errors === undefined ? 'Error totals unavailable.' : showingErrors && !errors ? 'No errors across ' + events.toLocaleString() + ' events.' : undefined}>
        <Counts rows={volume} marker={marker} field={countField} label={showingErrors ? 'Errors' : 'Events'}
          color={showingErrors ? 'var(--chart-coral)' : 'var(--chart-teal)'} />
      </Panel>
    </div>{table}</section>;
  }
  return <section className="chart-section">{controls}<div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
    <Panel title="Event volume" detail={volumeDetail} empty={events ? undefined : noEvents}>
      <Counts rows={volume} field="events" label="Events" color="var(--chart-teal)" />
    </Panel>
    {latencyPanel}
    <Panel title="Errors" detail={'ERROR and CRITICAL, ' + range}
      empty={!events ? noEvents : errors === undefined ? 'Error totals unavailable.' : !errors ? 'No errors across ' + events.toLocaleString() + ' events.' : undefined}>
      <Counts rows={volume} field="errors" label="Errors" color="var(--chart-coral)" />
    </Panel>
    <Panel title="Incident frequency" detail="Incidents opened in the last 7 days"
      empty={!days.length ? 'Incident history unavailable.' : days.some(row => row.incidents > 0) ? undefined : 'No incidents opened in the last 7 days.'}>
      <Counts rows={days} field="incidents" label="Incidents" color="var(--chart-teal)" />
    </Panel>
  </div>{table}</section>;
});
