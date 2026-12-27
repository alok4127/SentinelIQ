import { AlertTriangle, CircleCheck, Clock3, Search, Info, OctagonAlert } from 'lucide-react';
import { Link } from 'react-router-dom';

export function metricName(metric: string) {
  return ({ latency_ms: 'Latency', error_rate: 'Error rate', timeout_rate: 'Timeout rate' } as Record<string, string>)[metric] ?? metric.replace(/_/g, ' ');
}
export function measurement(metric: string, value: number) {
  const unit = metric === 'latency_ms' ? ' ms' : ['error_rate','timeout_rate'].includes(metric) ? '%' : '';
  return Number.isFinite(value) ? value.toLocaleString() + unit : '—';
}
export function incidentName(title: string) {
  const parts = /^Degradation and anomalous (latency_ms|error_rate|timeout_rate) in (.+)$/.exec(title);
  if (!parts) return title;
  const service = parts[2].replace(/[-_]/g, ' ').replace(/^sentineliq\b/i, 'SentinelIQ');
  return service.charAt(0).toUpperCase() + service.slice(1) + ' ' + metricName(parts[1]).toLowerCase() + ' spike';
}
export function elapsed(start: string) {
  const mins = Math.floor((Date.now() - Date.parse(start)) / 60000);
  if (!Number.isFinite(mins) || mins < 0) return 'Unknown duration';
  if (!mins) return '<1 min';
  if (mins < 60) return mins + ' min';
  if (mins < 1440) return Math.floor(mins / 60) + 'h ' + mins % 60 + 'm';
  return Math.floor(mins / 1440) + 'd ' + Math.floor(mins / 60) % 24 + 'h';
}
const levels = ['INFO', 'WARN', 'ERROR', 'CRITICAL'];

export function Signal({ value, meter = false }: { value: string; meter?: boolean }) {
  const rank = meter ? levels.indexOf(value) : -1;
  const [Icon, tone] = ['HEALTHY','UP','RESOLVED'].includes(value) ? [CircleCheck, 'success'] :
    ['CRITICAL','ERROR','UNHEALTHY','DOWN'].includes(value) ? [OctagonAlert, 'critical'] :
    ['WARN','DEGRADED','OPEN'].includes(value) ? [AlertTriangle, 'warning'] :
    value === 'INVESTIGATING' ? [Search, 'investigating'] :
    value === 'ACKNOWLEDGED' ? [Clock3, 'info'] : [Info, 'info'];
  return <span className={'signal signal-' + tone} key={value}>{rank < 0 ? <Icon size={14} aria-hidden="true" /> :
    <svg width="16" height="14" viewBox="0 0 16 14" fill="currentColor" aria-hidden="true">
      {levels.map((key, i) => <rect key={key} x={i * 4} y={9 - 3 * i} width="3" height={5 + 3 * i}
        rx=".6" opacity={i <= rank ? 1 : .18} />)}
    </svg>}
    {value === 'WARN' ? 'Warning' : value[0] + value.slice(1).toLowerCase().replace(/_/g, ' ')}</span>;
}
export function ServiceLinks({ service }: { service: string }) {
  const suffix = '?service=' + encodeURIComponent(service);
  return <div className="context-links">
    <Link to={'/services/' + encodeURIComponent(service)}>{service}</Link>
    <Link to={'/events' + suffix}>Events</Link>
    <Link to={'/anomalies' + suffix}>Anomalies</Link>
    <Link to={'/incidents' + suffix}>Incidents</Link>
    <Link to={'/topology' + suffix}>Topology</Link>
  </div>;
}
