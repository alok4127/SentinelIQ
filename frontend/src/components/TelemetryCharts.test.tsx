import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { countTotal, RuntimeTrace, TelemetryCharts } from './TelemetryCharts';
import type { AnalyticsOverview } from '../types';

describe('live dashboard charts', () => {
  it('reports unknown for missing or incomplete samples', () => {
    expect(countTotal([], 'events')).toBeUndefined();
    expect(countTotal([{ time: '10:00', events: 1, errors: NaN }], 'errors')).toBeUndefined();
  });
  it('preserves measured zero', () => {
    expect(countTotal([{ time: '10:00', events: 0, errors: 0 }], 'events')).toBe(0);
  });
  it('shows measured tail latency when the median is missing', () => {
    const data = { timeSeriesLatency: [{ time: '10:00', samples: 4, p50: NaN, p95: 23, p99: 25 }] } as AnalyticsOverview;
    expect(renderToStaticMarkup(<TelemetryCharts range="1h" data={data} />)).toContain('One interval with readings');
  });
  it('distinguishes missing history from a quiet monitored window', () => {
    const missing = renderToStaticMarkup(<TelemetryCharts range="1h" />);
    expect(missing).toContain('Incident history unavailable');
    expect(missing).toContain('No latency readings');
    expect(missing).not.toContain('No errors across');
    const data = {
      timeSeriesVolume: [{ time: '10:00', events: 12, errors: 0 }],
      timeSeriesLatency: [{ time: '10:00', samples: 12, p50: 0, p95: 1, p99: 2 }],
      incidentFrequencyByDay: [{ day: 'Fri', incidents: 0 }],
    } as AnalyticsOverview;
    const quiet = renderToStaticMarkup(<TelemetryCharts range="1h" data={data} />);
    expect(quiet).toContain('No errors across 12 events');
    expect(quiet).toContain('No incidents opened');
    expect(quiet).toContain('One interval with readings');
    data.timeSeriesLatency[0].samples = 0;
    data.timeSeriesVolume[0].errors = 1;
    const changed = renderToStaticMarkup(<TelemetryCharts range="15m" data={data} />);
    expect(changed).toContain('No latency readings');
    expect(changed).not.toContain('No errors across');
    expect(changed).toContain('1 min intervals');
  });

  it('focuses sparse activity while keeping silent intervals and a tabular alternative', () => {
    const data = {
      timeSeriesVolume: [0, 4, 0, 2, 0].map((events,i) => ({ time: '12:0' + i, events, errors: 0 })),
      timeSeriesLatency: [{ time: '12:03', samples: 2, p50: 0.001, p95: 99999, p99: 99999 }],
    } as AnalyticsOverview;
    const html = renderToStaticMarkup(<TelemetryCharts data={data} range="15m" variant="dashboard" />);
    expect(html).toContain('3 of 5 shown');
    expect(html.match(/height:0%/g)).toHaveLength(3);
    expect(html).toContain('Trend unavailable');
    expect(html).toContain('Show full window');
    expect(html).toContain('&lt;0.01 ms');
    expect(html).toContain('<td>99999</td>');
    expect(html.match(/scope="row"/g)).toHaveLength(5);
    expect(html).toContain('12:02');
  });

  it('reports an empty measured window without implying a zero error rate', () => {
    const data = { timeSeriesVolume: [{ time: '12:00', events: 0, errors: 0 }] } as AnalyticsOverview;
    const html = renderToStaticMarkup(<TelemetryCharts data={data} range="24h" />);
    expect(html).toContain('No events in this window');
    expect(html).not.toContain('No errors across');
  });

  it('only draws a trace for multiple valid measurements and accepts zero', () => {
    const rows = [0, -1, null, 2].map((latencyMs, i) => ({
      occurredAt: new Date(20000 - i * 5000).toISOString(), attributes: { latencyMs },
    }));
    expect(renderToStaticMarkup(<RuntimeTrace readings={rows.slice(0, 3)} />)).toBe('');
    expect(renderToStaticMarkup(<RuntimeTrace readings={rows} />)).toContain('2 samples');
  });
});
