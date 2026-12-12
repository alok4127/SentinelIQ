export function formatLatency(value?: number | null): string {
  return value == null ? "—" : `${value} ms`;
}
