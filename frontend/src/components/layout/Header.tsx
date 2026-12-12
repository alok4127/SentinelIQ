import { usePermission } from '../../hooks/useAccess';
import React from 'react';
import { useLocation, Link } from 'react-router-dom';
import { Sun, Moon, Square, Menu, ChevronRight } from 'lucide-react';
import { useUiStore } from '../../stores/useUiStore';
import { useRealtimeStream } from '../../hooks/useRealtimeStream';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../services/api';

const routeMeta: Record<string, { title: string; subtitle: string; parent?: { label: string; path: string } }> = {
  '/dashboard': { title: 'Overview', subtitle: '' },
  '/incidents': { title: 'Incident Intelligence', subtitle: 'Correlated Outage Records & Evidence' },
  '/services': { title: 'Service Catalog', subtitle: 'Distributed Microservice Topology & SLA' },
  '/analytics': { title: 'Platform Analytics', subtitle: 'Reliability Metrics & Resolution Velocity' },
  '/simulator': { title: 'Telemetry Simulator', subtitle: 'Deterministic Failure Cascade Evaluation' },
  '/settings': { title: 'Preferences', subtitle: 'Appearance & Operational Cadence' },
  '/events': { title: 'Events Stream', subtitle: 'Normalized Ingestion Telemetry Stream' },
  '/anomalies': { title: 'Statistical Anomalies', subtitle: 'Real-time Z-Score & EWMA Baseline Deviations' },
  '/topology': { title: 'Topology Graph', subtitle: 'Directed Service Dependency Traversal' },
  '/system-health': { title: 'System Health', subtitle: 'Cluster Readiness & Infrastructure Guarantees' },
};

export const Header: React.FC = () => {
  const canOperate = usePermission('OPERATE');
  const { resolvedTheme, setTheme, toggleMobileMenu } = useUiStore();
  const { status: sseStatus } = useRealtimeStream();
  const location = useLocation();
  const queryClient = useQueryClient();

  const { data: simulatorStatus } = useQuery({
    enabled: canOperate,
    queryKey: ['simulator-status'],
    queryFn: () => api.getSimulatorStatus(),
    refetchInterval: 2500,
  });

  const stopSimMutation = useMutation({
    mutationFn: () => api.stopSimulator(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['simulator-status'] }),
  });

  const isDark = resolvedTheme === 'dark';

  // Determine current page title & breadcrumbs
  const pathname = location.pathname;
  let pageInfo = routeMeta[pathname];
  let breadcrumbChild: string | null = null;
  let breadcrumbParent: { label: string; path: string } | null = null;

  if (!pageInfo) {
    if (pathname.startsWith('/incidents/')) {
      const id = pathname.replace('/incidents/', '');
      pageInfo = { title: id, subtitle: 'Incident Investigation Dossier' };
      breadcrumbParent = { label: 'Incidents', path: '/incidents' };
      breadcrumbChild = id;
    } else if (pathname.startsWith('/services/')) {
      const name = pathname.replace('/services/', '');
      pageInfo = { title: name, subtitle: 'Microservice Specifications & Health' };
      breadcrumbParent = { label: 'Services', path: '/services' };
      breadcrumbChild = name;
    } else {
      pageInfo = { title: 'SentinelIQ', subtitle: 'Incident Intelligence' };
    }
  }

  // Live status mapping
  const connectionLabel =
    sseStatus === 'CONNECTED' ? 'Connected' : sseStatus === 'CONNECTING' ? 'Reconnecting' : 'Disconnected';

  const connectionBadgeClass =
    sseStatus === 'CONNECTED'
      ? 'text-success border-success/30 bg-success/10'
      : sseStatus === 'CONNECTING'
      ? 'text-warning border-warning/30 bg-warning/10'
      : 'text-critical border-critical/30 bg-critical/10';

  return (
    <header className="console-header h-14 bg-surface border-b border-border px-4 md:px-6 xl:px-8 flex items-center justify-between z-20 shrink-0">
      {/* Left: Mobile Toggle & Page Title / Breadcrumbs */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={toggleMobileMenu}
          className="md:hidden p-2 rounded-lg text-text-muted hover:text-text-primary hover:bg-raised transition-colors shrink-0"
          aria-label="Open navigation menu"
          aria-haspopup="dialog"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0">
          {breadcrumbParent ? (
            <div className="flex items-center gap-1.5 text-xs font-mono">
              <Link to={breadcrumbParent.path} className="text-text-muted hover:text-accent-primary transition-colors">
                {breadcrumbParent.label}
              </Link>
              <ChevronRight className="w-3.5 h-3.5 text-text-muted" />
              <span className="text-text-primary font-bold truncate max-w-[150px] sm:max-w-xs">{breadcrumbChild}</span>
            </div>
          ) : (
            <div className="flex items-baseline gap-2">
              <h2 className="text-sm md:text-base font-bold text-text-primary truncate">{pageInfo.title}</h2>
            </div>
          )}
        </div>
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
        {/* Simulator Active Notification */}
        {canOperate && simulatorStatus?.running && (
          <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-full text-xs font-mono bg-accent-primary/10 border border-accent-primary/30 text-accent-primary">
            <span className="w-1.5 h-1.5 rounded-full bg-accent-primary" aria-hidden="true" />
            <span className="font-semibold truncate max-w-[110px] md:max-w-none">
              {simulatorStatus.scenario}
            </span>
            <span className="text-text-muted text-[11px]">({simulatorStatus.remainingSeconds}s)</span>
            <button
              onClick={() => stopSimMutation.mutate()}
              disabled={stopSimMutation.isPending}
              className="text-critical hover:underline flex items-center gap-0.5 font-bold text-[10px]"
              title="Stop simulation"
            >
              <Square className="w-2.5 h-2.5 fill-critical" />
              Stop
            </button>
          </div>
        )}

        {/* Live SSE Connection State Indicator (Phase 3.2: Connected / Reconnecting / Disconnected) */}
        <div
          role="status"
          className={`stream-indicator flex items-center gap-1.5 px-2 py-1 rounded-md text-xs border ${connectionBadgeClass}`}
          title={`SSE Stream status: ${connectionLabel}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden="true" />
          <span className="font-medium">{connectionLabel}</span>
        </div>

        {/* Theme Toggle Button */}
        <button
          onClick={() => setTheme(isDark ? 'light' : 'dark')}
          className="p-1.5 md:p-2 rounded-lg border border-border bg-raised hover:bg-surface text-text-secondary hover:text-text-primary transition-colors"
          title={`Switch to ${isDark ? 'Light' : 'Dark'} mode`}
          aria-label="Toggle theme"
        >
          {isDark ? <Sun className="w-4 h-4 text-warning" /> : <Moon className="w-4 h-4 text-accent-primary" />}
        </button>

      </div>
    </header>
  );
};
