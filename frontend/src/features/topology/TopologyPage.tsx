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

export function catalogGraph(services: Service[]) {
  const sorted = [...services].sort((a, b) => a.name.localeCompare(b.name));
  const nodes: NodeLayout[] = sorted.map((service, i) => ({
    id: service.id, name: service.name, tier: service.tier,
    x: 40 + (i % 4) * 260, y: 30 + Math.floor(i / 4) * 145,
  }));
  const byName = new Map(nodes.map(node => [identity(node.name), node]));
  const edges = sorted.flatMap(service => [...new Set((service.dependencies ?? []).map(identity))]
    .flatMap(name => {
      const target = byName.get(name);
      return target ? [{ from: service.name, to: target.name }] : [];
    }));
  return { nodes, edges };
}

export const TopologyPage: React.FC = () => {
  const [zoom, setZoom] = useState<number>(1);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);

  const { data: services, isError, refetch, isLoading } = useQuery({
    queryKey: ['services'],
    queryFn: () => api.getServices(),
    refetchInterval: 60000,
  });

  const { data: incidents, isError: incidentError, refetch: retryIncidents } = useQuery({
    queryKey: ['incidents', 'topology'],
    queryFn: () => api.getIncidents({ size: 50 }),
    refetchInterval: 60000,
  });

  const activeIncidents = (incidents?.content ?? []).filter(inc => inc.status !== 'RESOLVED');
  const { nodes, edges } = catalogGraph(services ?? []);
  const affectedServicesSet = new Set<string>();
  activeIncidents.forEach((inc) => inc.affectedServices?.forEach((s) => affectedServicesSet.add(identity(s))));

  const serviceMap = new Map<string, Service>();
  services?.forEach((s) => serviceMap.set(s.name, s));

  const activeNodeData = selectedNode ? serviceMap.get(selectedNode) : null;

  if (isError && !services) return <QueryError resource="the service catalog" retry={() => void refetch()} />;
  if (isLoading) return <p role="status" className="p-5 text-text-muted">Loading the service catalog...</p>;
  return (
    <div className="space-y-6 h-[calc(100vh-8.5rem)] flex flex-col">
      {isError && <p role="status" className="text-sm text-warning">Refresh failed. Showing the last available data.</p>}
      {/* Header & Controls */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-text-primary tracking-tight">Service Topology Graph</h1>
          <p className="text-xs text-text-muted mt-0.5">
            Configured catalog dependencies (including seeded examples). Highlighted links connect two services named in the same active incident among the latest 50 incidents.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg border border-border bg-surface text-xs font-mono">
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
      {nodes.length === 0 && <p>No services in the catalog.</p>}
      {/* Main Canvas & Details Split */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-4 gap-6 min-h-0">
        {/* Interactive SVG Canvas */}
        <div className="lg:col-span-3 rounded-xl bg-surface border border-border overflow-hidden relative flex items-center justify-center p-4">
          <div
            className="w-full h-full flex items-center justify-center transition-transform duration-150"
            style={{ transform: `scale(${zoom})` }}
          >
            <svg viewBox={`0 0 1080 ${Math.max(250, Math.ceil(nodes.length / 4) * 145)}`} className="w-full h-full max-h-[500px]">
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
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--color-border)" />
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
                      d={`M ${source.x + 85} ${source.y + 35} C ${source.x + 140} ${source.y + 35}, ${
                        target.x - 40
                      } ${target.y + 35}, ${target.x} ${target.y + 35}`}
                      fill="none"
                      stroke={isAffectedEdge ? 'var(--color-critical)' : 'var(--color-border)'}
                      strokeWidth={isAffectedEdge ? 2.5 : 1.5}
                      strokeDasharray={isAffectedEdge ? '5 3' : 'none'}
                      markerEnd={isAffectedEdge ? 'url(#arrow-critical)' : 'url(#arrow)'}
                      className={isAffectedEdge ? 'animate-pulse' : ''}
                    />
                  </g>
                );
              })}

              {/* Render Microservice Nodes */}
              {nodes.map((node) => {
                const svc = serviceMap.get(node.name);
                const isAffected = affectedServicesSet.has(identity(node.name)) || (svc?.activeIncidentsCount ?? 0) > 0;
                const isSelected = selectedNode === node.name;
                const isHealthy = svc?.healthStatus === 'HEALTHY' && !isAffected;

                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    className="cursor-pointer group"
                    role="button" tabIndex={0} aria-label={node.name} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedNode(node.name); } }}
                    onClick={() => setSelectedNode(node.name)}
                  >
                    {/* Node Card Box */}
                    <rect
                      width="170"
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
                      x="32"
                      y="28"
                      className="fill-text-primary font-mono text-[13px] font-bold select-none"
                    >
                      {node.name}
                    </text>
                    <text
                      x="20"
                      y="52"
                      className="fill-text-muted font-mono text-[10px] select-none"
                    >
                      {node.tier} | P95: {formatLatency(svc?.p95LatencyMs)}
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
                <span className="text-[10px] font-mono uppercase text-text-muted">Node Inspector</span>
                <h3 className="text-base font-bold font-mono text-text-primary mt-0.5">{activeNodeData.name}</h3>
                <span className="text-xs text-text-secondary">{activeNodeData.description}</span>
              </div>

              <div className="pt-3 border-t border-border space-y-2 font-mono text-xs">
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
                  <span className="text-text-primary font-bold">{activeNodeData.throughputRps} eps</span>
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
                <span className="text-[11px] font-mono text-text-muted block mb-1.5">Downstream Links:</span>
                <div className="flex flex-wrap gap-1">
                  {activeNodeData.dependencies?.length > 0 ? (
                    activeNodeData.dependencies.map((d) => (
                      <span
                        key={d}
                        className="px-2 py-0.5 rounded bg-raised border border-border text-[11px] font-mono text-accent-secondary"
                      >
                        {d}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-text-muted font-mono">No downstream links</span>
                  )}
                </div>
              </div>

              <p className="text-xs">{activeNodeData.recentAnomaliesCount} recent anomalies · {activeNodeData.activeIncidentsCount} active incidents</p>
              {activeIncidents.filter(i => i.affectedServices.some(s => identity(s) === identity(activeNodeData.name))).map(i =>
                <Link key={i.id} className="block text-accent-primary underline" to={`/incidents/${encodeURIComponent(i.id)}`}>{i.title}</Link>)}
              <Link
                to={`/services/${encodeURIComponent(activeNodeData.name)}`}
                className="mt-4 block w-full py-2 rounded-lg bg-accent-primary text-[color:var(--on-accent)] text-center text-xs font-mono font-bold hover:bg-accent-primary/90 transition-colors"
              >
                Inspect Telemetry Dossier →
              </Link>
            </div>
          ) : (
            <div className="text-center text-text-muted text-xs font-mono my-auto">
              Select a service node in the topology diagram to inspect telemetry and dependency metrics.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
