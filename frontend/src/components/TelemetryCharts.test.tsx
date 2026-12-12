import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RuntimeTrace, TelemetryCharts } from './TelemetryCharts';
import type { AnalyticsOverview } from '../types';

describe('live dashboard charts', () => {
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

  it('only draws a trace for multiple valid measurements and accepts zero', () => {
    const rows = [0, -1, null, 2].map((latencyMs, i) => ({
      occurredAt: new Date(20000 - i * 5000).toISOString(), attributes: { latencyMs },
    }));
    expect(renderToStaticMarkup(<RuntimeTrace readings={rows.slice(0, 3)} />)).toBe('');
    expect(renderToStaticMarkup(<RuntimeTrace readings={rows} />)).toContain('2 samples');
  });
});
