import { useFilters } from '../../hooks/useFilters';
import { QueryError } from '../../components/QueryError';
import { formatLatency } from '../../services/formatLatency';
import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../services/api';
import { Link } from 'react-router-dom';
import { Server, Search, Filter, ShieldCheck, AlertTriangle, Activity } from 'lucide-react';
import { Service } from '../../types';

export const ServicesPage: React.FC = () => {
  const { searchQuery, setSearchQuery, field, update } = useFilters();
  const healthFilter = field('health');

  const { data: services, isLoading, isError, refetch } = useQuery({
    queryKey: ['services'],
    queryFn: () => api.getServices(),
    refetchInterval: 5000,
  });

  const filteredServices = useMemo(() => {
    if (!services) return [];
    return services.filter((s) => {
      const matchesSearch =
        s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (s.description ?? '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.tier.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesHealth = !healthFilter || s.healthStatus === healthFilter;
      return matchesSearch && matchesHealth;
    });
  }, [services, searchQuery, healthFilter]);

  if (isError && !services) return <QueryError resource="services" retry={() => void refetch()} />;
  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-text-muted font-mono text-xs gap-3">
        <div className="w-6 h-6 border-2 border-accent-primary border-t-transparent rounded-full animate-spin" />
        <span>Polling service topology registry...</span>
      </div>
    );
  }

  const allServices = services || [];
  const healthyCount = allServices.filter((s) => s.healthStatus === 'HEALTHY').length;
  const degradedCount = allServices.filter((s) => s.healthStatus === 'DEGRADED').length;
  const criticalCount = allServices.filter((s) => s.healthStatus === 'CRITICAL' || s.healthStatus === 'UNHEALTHY').length;

  return (
    <div className="space-y-6">
      {isError && <p role="status" className="text-sm text-warning">Refresh failed. Showing the last available data.</p>}
      {/* Title */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-text-primary tracking-tight">Service Catalog & Health</h1>
          <p className="text-xs text-text-muted mt-0.5">
            Inspect service readings, dependencies and associated incidents
          </p>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-mono">
            <Search className="w-3.5 h-3.5 text-text-muted" />
            <input
              type="text"
              aria-label="Search service name or tier" placeholder="Search service name or tier..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-transparent text-text-primary outline-none text-xs font-mono w-48 placeholder:text-text-muted"
            />
          </div>

          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-mono">
            <Filter className="w-3.5 h-3.5 text-text-muted" />
            <select aria-label="Health filter" value={healthFilter}
              onChange={(e) => update('health', e.target.value)}
              className="bg-transparent text-text-primary outline-none cursor-pointer"
            >
              <option value="">All Health States</option>
              <option value="HEALTHY">HEALTHY</option>
              <option value="DEGRADED">DEGRADED</option>
              <option value="UNHEALTHY">UNHEALTHY</option>
              <option value="CRITICAL">CRITICAL</option>
            </select>
          </div>
        </div>
      </div>

      <div className="catalog-health">
        <span><ShieldCheck size={16}/> Healthy <b>{healthyCount} / {allServices.length}</b></span>
        <span><AlertTriangle size={16}/> Degraded <b>{degradedCount}</b></span>
        <span><Activity size={16}/> Critical <b>{criticalCount}</b></span>
      </div>

      {/* Services Grid */}
      <div className="service-list">
        {filteredServices.length === 0 ? (
          <div className="col-span-full p-12 text-center text-xs font-mono text-text-muted border border-dashed border-border rounded-xl">
            No microservices match current search and health filter criteria.
          </div>
        ) : (
          filteredServices.map((svc: Service) => (
            <Link
              key={svc.id}
              to={`/services/${encodeURIComponent(svc.name)}`}
              className="p-5 rounded-xl bg-surface border border-border card-hover flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-raised border border-border text-text-muted">
                    {svc.tier}
                  </span>
                  <span
                    className={`badge ${
                      svc.healthStatus === 'HEALTHY'
                        ? 'badge-success'
                        : svc.healthStatus === 'DEGRADED'
                        ? 'badge-warning'
                        : 'badge-critical'
                    }`}
                  >
                    {svc.healthStatus}
                  </span>
                </div>

                <div className="flex items-center gap-2.5 mb-1.5">
                  <div className="w-7 h-7 rounded-lg bg-accent-primary/10 border border-accent-primary/30 flex items-center justify-center text-accent-primary shrink-0">
                    <Server className="w-3.5 h-3.5 text-accent-primary" />
                  </div>
                  <h3 className="font-bold text-sm text-text-primary font-mono">{svc.name}</h3>
                </div>
                <p className="text-xs text-text-secondary line-clamp-2 mb-4">{svc.description}</p>
              </div>

              <div className="pt-3 border-t border-border space-y-3">
                {/* Metric Row */}
                <div className="service-rates font-mono text-xs">
                  <div className="p-2 rounded-lg bg-raised">
                    <span className="text-[10px] text-text-muted block">Throughput</span>
                    <span className="font-bold text-text-primary">{svc.throughputRps} eps</span>
                  </div>
                  <div className="p-2 rounded-lg bg-raised">
                    <span className="text-[10px] text-text-muted block">P95 Latency</span>
                    <span className="font-bold text-text-primary">{formatLatency(svc.p95LatencyMs)}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-raised">
                    <span className="text-[10px] text-text-muted block">Error Rate</span>
                    <span
                      className={`font-bold ${
                        svc.errorRatePercent > 3 ? 'text-critical' : 'text-text-primary'
                      }`}
                    >
                      {svc.errorRatePercent}%
                    </span>
                  </div>
                </div>

                {/* Anomalies & Dependencies Pill */}
                <div className="flex items-center justify-between text-xs font-mono pt-1">
                  <div className="flex items-center gap-1 text-[11px] text-text-muted">
                    <span>Anomalies:</span>
                    <span className={`font-bold ${svc.recentAnomaliesCount > 0 ? 'text-warning' : 'text-text-primary'}`}>
                      {svc.recentAnomaliesCount}
                    </span>
                  </div>
                  <span className="text-text-secondary text-[11px] truncate max-w-[150px]">
                    {svc.dependencies?.length > 0 ? `→ ${svc.dependencies.join(', ')}` : 'Leaf node'}
                  </span>
                </div>
              </div>
            </Link>
          ))
        )}
      </div>
    </div>
  );
};
