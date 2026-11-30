export function MetricValue({ value, loading = false }: { value: string | number; loading?: boolean }) {
  return loading ? <span className="metric-value-placeholder" role="status" aria-label="Loading value"><span className="sr-only">Loading value</span></span> : <>{value}</>;
}
