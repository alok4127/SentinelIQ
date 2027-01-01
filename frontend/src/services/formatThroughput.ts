const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

export function formatThroughput(rate?: number | null) {
  if (rate == null || !Number.isFinite(rate)) return '—';
  if (rate > 0 && rate < 0.01) return '<0.01 eps';
  return number.format(rate) + ' eps';
}
