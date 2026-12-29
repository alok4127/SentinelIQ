import { usePermission } from '../../hooks/useAccess';
import React from 'react';
import { useLocation, Link } from 'react-router-dom';
import { Sun, Moon, Square, Menu, ChevronRight } from 'lucide-react';
import { useUiStore } from '../../stores/useUiStore';
import { useRealtimeStream } from '../../hooks/useRealtimeStream';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../services/api';

const routeTitles: Record<string, string> = {
  '/dashboard': 'Overview', '/incidents': 'Incidents', '/services': 'Services',
  '/analytics': 'Analytics', '/simulator': 'Simulator', '/settings': 'Settings',
  '/events': 'Event explorer', '/anomalies': 'Anomalies', '/topology': 'Topology',
  '/system-health': 'System health',
};

export const Header: React.FC = () => {
  const canOperate = usePermission('OPERATE');
  const { resolvedTheme, setTheme, toggleMobileMenu } = useUiStore();
  const { status: sseStatus, reconnecting } = useRealtimeStream();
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
  const parent = '/' + pathname.split('/')[1];
  React.useEffect(() => {
    document.title = (routeTitles[parent] || 'Console') + ' | SentinelIQ'
  }, [parent])
  const breadcrumbParent = parent !== pathname ? { label: routeTitles[parent], path: parent } : null;
  const breadcrumbChild = pathname.slice(parent.length + 1);

  // Live status mapping
  const connectionLabel =
    sseStatus === 'CONNECTED' ? 'Connected' : sseStatus === 'CONNECTING' ? (reconnecting ? 'Reconnecting' : 'Connecting') : 'Disconnected';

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
          ) : parent === '/dashboard' ? (
            <span className="md:hidden text-sm font-bold truncate text-text-primary">SentinelIQ</span>
          ) : (
            <div className="flex items-baseline gap-2">
              <span className="text-sm md:text-base font-bold text-text-primary truncate">{routeTitles[parent]}</span>
            </div>
          )}
        </div>
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
        {/* Simulator Active Notification */}
        {canOperate && simulatorStatus?.running && (
          <div className="hidden lg:flex items-center gap-2 px-2.5 py-1 rounded-full text-xs font-mono bg-accent-primary/10 border border-accent-primary/30 text-accent-primary">
            <span className="w-1.5 h-1.5 rounded-full bg-accent-primary" aria-hidden="true" />
            <span className="font-semibold truncate max-w-[110px] xl:max-w-none">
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
