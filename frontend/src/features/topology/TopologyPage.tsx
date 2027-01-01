import { formatThroughput } from '../../services/formatThroughput';
import { useFilters } from '../../hooks/useFilters';
import { incidentName } from '../../components/Signals';
import { QueryError } from '../../components/QueryError';
import { formatLatency } from '../../services/formatLatency';
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../services/api';
import { Service } from '../../types';
import { ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';

interface NodeLayout {
  id: string;
  name: string;
  tier: string;
  x: number;
  y: number;
}

const identity = (name: string) => name.trim().toLowerCase();

export function catalogGraph(services: Service[], columns = 4) {
  const sorted = [...services].sort((a, b) => a.name.localeCompare(b.name));
  const nodes: NodeLayout[] = sorted.map((service, i) => ({
    id: service.id, name: service.name, tier: service.tier,
    x: 40 + (i % columns) * 260, y: 30 + Math.floor(i / columns) * 130,
  }));
  const byName = new Map(nodes.map(node => [identity(node.name), node]));
  const edges = sorted.flatMap(service => [...new Set((service.dependencies ?? []).map(identity))]
    .flatMap(name => {
      const target = byName.get(name);
      return target ? [{ from: service.name, to: target.name }] : [];
    }));
  return { nodes, edges };
}

// Route long connections through the gutters, outside other cards.
function edgePath(from: NodeLayout, to: NodeLayout): string {
  const right = from.x + 218;
  const y = from.y + 35;
  if (from.y === to.y && to.x - from.x === 260) {
    return `M ${right} ${y} H ${to.x}`;
  }
  if (from.y === to.y && from.x - to.x === 260) {
    return `M ${from.x} ${y} H ${to.x + 218}`;
  }
  const down = to.y > from.y;
  if (from.x === to.x) {
    // On phones a direct link can use the gap, leaving the side for longer paths.
    if (Math.abs(to.y - from.y) === 130) {
      return `M ${from.x + (down ? 100 : 118)} ${from.y + (down ? 70 : 0)} V ${to.y + (down ? 0 : 70)}`;
    }
    const side = down ? right : from.x;
    const offset = (down ? 1 : -1) * (12 + 5 * ((from.y - 30) / 130 % 4));
    return `M ${side} ${y} h ${offset} V ${to.y + 35} H ${side}`;
  }
  const lane = to.y + (down ? -26 : 96);
  return `M ${right} ${y} h 20 V ${lane} H ${to.x + 109} V ${to.y + (down ? 0 : 70)}`;
}

export const TopologyPage: React.FC = () => {
  const [zoom, setZoom] = useState<number>(1);
  const { serviceFilter: selectedNode, setServiceFilter: setSelectedNode } = useFilters();

  const { data: services, isError, refetch, isLoading } = useQuery({
    queryKey: ['services'],
    queryFn: () => api.getServices(),
    refetchInterval: 60000,
  });

  const { data: incidents, isError: incidentError, refetch: retryIncidents } = useQuery({
    queryKey: ['incidents', 'topology'],
    queryFn: () => api.getIncidents({ active: true, size: 50 }),
    refetchInterval: 60000,
  });

  const activeIncidents = (incidents?.content ?? []).filter(inc => inc.status !== 'RESOLVED');
  const [canvas, setCanvas] = useState<HTMLDivElement | null>(null);
  const [capacity, setCapacity] = useState(4);
  React.useEffect(() => {
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      setCapacity(Math.max(1, Math.min(4, Math.floor(entry.contentRect.width / 230))));
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [canvas]);
  const columns = Math.min(capacity, services?.length || 1);
  const { nodes, edges } = catalogGraph(services ?? [], columns);
  const affectedServicesSet = new Set<string>();
  activeIncidents.forEach((inc) => inc.affectedServices?.forEach((s) => affectedServicesSet.add(identity(s))));

  const serviceMap = new Map<string, Service>();
  services?.forEach((s) => serviceMap.set(s.name, s));

  const activeNodeData = selectedNode ? serviceMap.get(selectedNode) : null;

  if (isError && !services) return <QueryError resource="the service catalog" retry={() => void refetch()} />;
  if (isLoading) return <p role="status" className="p-5 text-text-muted">Loading the service catalog...</p>;
  return (
    <div className="topology space-y-4 flex flex-col">
      {isError && <p role="status" className="text-sm text-warning">Refresh failed. Showing the last available data.</p>}
      {/* Header & Controls */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-text-primary tracking-tight">Service Topology Graph</h1>
          <p className="text-xs text-text-muted mt-0.5">
            Select a service to inspect its dependencies. Highlighted links connect services in the same incident among the 50 highest-priority open incidents. The catalog includes sample services.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
          <div className="flex items-center gap-1 p-1 rounded-lg border border-border bg-surface text-xs">
            <button
              onClick={() => setZoom((z) => Math.max(0.7, z - 0.1))}
              className="p-1 rounded-md hover:bg-raised text-text-muted hover:text-text-primary transition-colors"
              title="Zoom Out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="px-2 text-text-muted">{Math.round(zoom * 100)}%</span>
            <button
              onClick={() => setZoom((z) => Math.min(1.4, z + 0.1))}
              className="p-1 rounded-md hover:bg-raised text-text-muted hover:text-text-primary transition-colors"
              title="Zoom In"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              onClick={() => setZoom(1)}
              className="p-1 rounded-md hover:bg-raised text-text-muted hover:text-text-primary border-l border-border ml-1 transition-colors"
              title="Reset Zoom"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {incidentError && <p role="status">Incident context could not refresh. <button className="underline" onClick={() => void retryIncidents()}>Retry incident context</button></p>}
      {nodes.length === 0 ? <p>No services in the catalog.</p> : !edges.length && <p className="text-xs text-text-muted">No dependencies are configured between these services.</p>}
      <label className="text-sm">Inspect service <select className="p-2 border border-border bg-surface rounded" value={selectedNode} onChange={e => setSelectedNode(e.target.value)}>
        <option value="">Select a node</option>{nodes.map(node => <option key={node.id}>{node.name}</option>)}
      </select></label>
      {/* Main Canvas & Details Split */}
      <div className="flex-1 grid grid-cols-1 xl:grid-cols-4 gap-6 min-h-0">
        {/* Interactive SVG Canvas */}
        <div ref={setCanvas} className="xl:col-span-3 min-w-0 rounded-xl bg-surface border border-border overflow-auto relative p-4">
          <div
            className="transition-[width] duration-150"
            style={{ width: `${zoom * 100}%` }}
          >
            <svg viewBox={`0 0 ${columns * 260 + 40} ${Math.max(1, Math.ceil(nodes.length / columns)) * 130}`} className="w-full">
              <defs>
                <marker
                  id="arrow"
                  viewBox="0 0 10 10"
                  refX="18"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--color-text-muted)" />
                </marker>
                <marker
                  id="arrow-critical"
                  viewBox="0 0 10 10"
                  refX="18"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--color-critical)" />
                </marker>
              </defs>

              {/* Render Connecting Edges */}
              {edges.map((edge) => {
                const source = nodes.find((n) => n.name === edge.from)!;
                const target = nodes.find((n) => n.name === edge.to)!;
                const isAffectedEdge =
                  activeIncidents.some(i => {
                    const names = i.affectedServices.map(identity);
                    return names.includes(identity(edge.from)) && names.includes(identity(edge.to));
                  });

                return (
                  <g key={`${edge.from}->${edge.to}`}>
                    <path
                      d={edgePath(source, target)}
                      fill="none"
                      stroke={isAffectedEdge ? 'var(--color-critical)' : 'var(--color-text-muted)'}
                      strokeWidth={isAffectedEdge ? 2.5 : 1.5}
                      strokeDasharray={isAffectedEdge ? '5 3' : 'none'}
                      markerEnd={isAffectedEdge ? 'url(#arrow-critical)' : 'url(#arrow)'}

                    />
                  </g>
                );
              })}

              {/* Render Microservice Nodes */}
              {nodes.map((node) => {
                const svc = serviceMap.get(node.name);
                const isAffected = affectedServicesSet.has(identity(node.name)) || (svc?.activeIncidentsCount ?? 0) > 0;
                const subtitle = node.tier + ' | P95: ' + formatLatency(svc?.p95LatencyMs);
                const isSelected = selectedNode === node.name;
                const isHealthy = svc?.healthStatus === 'HEALTHY' && !isAffected;

                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    className="cursor-pointer group"
                    role="button" tabIndex={0} aria-label={node.name + ' ' + subtitle} aria-pressed={isSelected}
                    onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedNode(node.name); } }}
                    onClick={() => setSelectedNode(node.name)}
                  >
                    {/* Node Card Box */}
                    <rect
                      width="218"
                      height="70"
                      rx="10"
                      className={`transition-all duration-150 ${
                        isAffected
                          ? 'fill-surface stroke-critical stroke-2'
                          : isSelected
                          ? 'fill-raised stroke-accent-primary stroke-2'
                          : 'fill-raised stroke-border hover:stroke-accent-primary/60 stroke-1'
                      }`}
                    />

                    {/* Status Pill Icon */}
                    <circle
                      cx="20"
                      cy="24"
                      r="4.5"
                      className={isAffected ? 'fill-critical' : isHealthy ? 'fill-success' : 'fill-warning'}
                    />

                    {/* Service Name & Tier */}
                    <text
                      textLength={node.name.length > 22 ? 176 : undefined} lengthAdjust="spacingAndGlyphs" x="32"
                      y="28"
                      className="fill-text-primary text-[13px] font-bold select-none"
                    >
                      {node.name}
                    </text>
                    <text aria-hidden="true"
                      x="20"
                      y="52"
                      className="fill-text-muted text-[10px] select-none"
                    >
                      {' ' + subtitle}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Selected Node Details Side Panel */}
        <div className="p-5 rounded-xl bg-surface border border-border flex flex-col justify-between overflow-y-auto">
          {activeNodeData ? (
            <div className="space-y-4">
              <div>
                <span className="text-[10px] text-text-muted">Node Inspector</span>
                <h2 className="text-base font-bold text-text-primary mt-0.5">{activeNodeData.name}</h2>
                <span className="text-xs text-text-secondary">{activeNodeData.description}</span>
              </div>

              <div className="pt-3 border-t border-border space-y-2 text-xs">
                <div className="flex justify-between py-1 border-b border-border/50">
                  <span className="text-text-muted">Health:</span>
                  <span
                    className={`font-bold ${
                      activeNodeData.healthStatus === 'HEALTHY'
                        ? 'text-success'
                        : activeNodeData.healthStatus === 'DEGRADED'
                        ? 'text-warning'
                        : 'text-critical'
                    }`}
                  >
                    {activeNodeData.healthStatus}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-border/50">
                  <span className="text-text-muted">Throughput:</span>
                  <span className="text-text-primary font-bold">{formatThroughput(activeNodeData.throughputRps)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-border/50">
                  <span className="text-text-muted">P50 / P95:</span>
                  <span className="text-text-primary font-bold">
                    {formatLatency(activeNodeData.p50LatencyMs)} / {formatLatency(activeNodeData.p95LatencyMs)}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-border/50">
                  <span className="text-text-muted">P99 Latency:</span>
                  <span className="text-text-primary font-bold">{formatLatency(activeNodeData.p99LatencyMs)}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-text-muted">Error Rate:</span>
                  <span
                    className={`font-bold ${
                      activeNodeData.errorRatePercent > 3 ? 'text-critical' : 'text-text-primary'
                    }`}
                  >
                    {activeNodeData.errorRatePercent}%
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-border">
                <span className="text-[11px] text-text-muted block mb-1.5">Downstream Links:</span>
                <div className="flex flex-wrap gap-1">
                  {activeNodeData.dependencies?.length > 0 ? (
                    activeNodeData.dependencies.map((d) => (
                      <span
                        key={d}
                        className="px-2 py-0.5 rounded bg-raised border border-border text-[11px] text-accent-secondary"
                      >
                        {d}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-text-muted">No downstream links</span>
                  )}
                </div>
              </div>

              <p className="text-xs">{activeNodeData.recentAnomaliesCount} recent anomalies, {activeNodeData.activeIncidentsCount} active incidents</p>
              {activeIncidents.filter(i => i.affectedServices.some(s => identity(s) === identity(activeNodeData.name))).map(i =>
                <Link key={i.id} className="block text-accent-primary underline" to={`/incidents/${encodeURIComponent(i.id)}`}>{incidentName(i.title)}</Link>)}
              <Link
                to={`/services/${encodeURIComponent(activeNodeData.name)}`}
                className="mt-4 block w-full py-2 rounded-lg bg-accent-primary text-[color:var(--on-accent)] text-center text-xs font-bold hover:bg-accent-primary/90 transition-colors"
              >
                Inspect service →
              </Link>
            </div>
          ) : (
            <div className="text-center text-text-muted text-xs my-auto">
              Select a service node in the topology diagram to inspect telemetry and dependency metrics.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
