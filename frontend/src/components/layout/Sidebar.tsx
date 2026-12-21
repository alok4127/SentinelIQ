import { usePermission } from '../../hooks/useAccess';
import React, { useEffect, useRef } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  AlertTriangle,
  Server,
  BarChart3,
  Sliders,
  Settings,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  Activity,
  Zap,
  Network,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../services/api';
import { useUiStore } from '../../stores/useUiStore';

const primaryNavItems = [
  { path: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { path: '/incidents', label: 'Incidents', icon: AlertTriangle, badgeKey: 'incidents' },
  { path: '/services', label: 'Services', icon: Server },
  { path: '/analytics', label: 'Analytics', icon: BarChart3 },
  { path: '/simulator', label: 'Simulator', icon: Sliders },
  { path: '/settings', label: 'Settings', icon: Settings },
];

const telemetryNavItems = [
  { path: '/events', label: 'Event explorer', icon: Activity },
  { path: '/anomalies', label: 'Anomalies', icon: Zap },
  { path: '/topology', label: 'Topology', icon: Network },
  { path: '/system-health', label: 'System Health', icon: ShieldCheck },
];

export const Sidebar: React.FC = () => {
  const canOperate = usePermission('OPERATE');
  const { sidebarCollapsed, toggleSidebar, mobileMenuOpen, setMobileMenuOpen } = useUiStore();
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = drawer.current;
    if (!dialog) return;
    if (mobileMenuOpen && !dialog.open) dialog.showModal();
    if (!mobileMenuOpen && dialog.open) dialog.close();
    const desktop = window.matchMedia?.('(min-width: 768px)');
    const onResize = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileMenuOpen(false);
    };
    desktop?.addEventListener('change', onResize);
    return () => desktop?.removeEventListener('change', onResize);
  }, [mobileMenuOpen, setMobileMenuOpen]);

  const { data: incidentsData } = useQuery({
    queryKey: ['incidents', 'stat', 'OPEN'],
    queryFn: () => api.getIncidents({ status: 'OPEN', size: 1 }),
    refetchInterval: 8000,
  });

  const openIncidents = incidentsData?.totalElements || 0;

  const content = (
    <div className="flex flex-col h-full bg-sidebar select-none">
      {/* Brand Header */}
      <div className="h-14 flex items-center justify-between px-4 border-b border-border shrink-0">
        <div className="flex items-center gap-3 overflow-hidden">
          <div className={sidebarCollapsed && !mobileMenuOpen ? "w-8 h-8 flex items-center justify-center text-accent-primary shrink-0" : "hidden"}>
            <ShieldAlert className="w-4 h-4 text-accent-primary" />
          </div>
          {(!sidebarCollapsed || mobileMenuOpen) && (
            <div className="truncate">
              <span className="console-brand text-text-primary">
                <ShieldAlert aria-hidden="true" size={20} />
                SentinelIQ
              </span>
            </div>
          )}
        </div>
        <div className="flex items-center">
          {/* Mobile close button */}
          {mobileMenuOpen ? (
            <button
              aria-label="Close navigation"
              onClick={() => setMobileMenuOpen(false)}
              className="md:hidden p-1 rounded-md text-text-muted hover:text-text-primary hover:bg-raised transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            <button
              onClick={toggleSidebar}
              aria-expanded={!sidebarCollapsed}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden md:flex p-1 rounded-md text-text-muted hover:text-text-primary hover:bg-raised transition-colors"
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {/* Navigation Links */}
      <nav aria-label="Main navigation" className="flex-1 px-1.5 py-4 space-y-4 overflow-y-auto">
        {/* Core Operations */}
        <div className="space-y-1">
          {(!sidebarCollapsed || mobileMenuOpen) && (
            <div className="px-3 pb-1.5 text-[10px] font-mono font-bold uppercase text-text-muted tracking-wider">
              Workspace
            </div>
          )}
          {primaryNavItems.filter(item => canOperate || item.path !== '/simulator').map((item) => {
            const Icon = item.icon;
            const isCollapsed = sidebarCollapsed && !mobileMenuOpen;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={() => setMobileMenuOpen(false)}
                aria-label={!isCollapsed ? undefined : item.badgeKey === 'incidents' && openIncidents > 0
                  ? `${item.label} ${openIncidents} open`
                  : item.label}
                title={isCollapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `flex items-center text-sm transition-colors group relative ${
                    isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2'
                  } ${
                    isActive
                      ? 'font-semibold'
                      : 'text-text-secondary hover:text-text-primary hover:bg-raised/50'
                  }`
                }
              >
                <div className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  {(!isCollapsed) && <span className="truncate">{item.label}</span>}
                </div>
                {item.badgeKey === 'incidents' && openIncidents > 0 && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-mono font-bold bg-critical/15 text-critical border border-critical/30 rounded-full ${
                      isCollapsed ? 'absolute -top-1 -right-1 px-1 py-0' : ''
                    }`}
                  >
                    {openIncidents}<span className="sr-only"> open</span>
                  </span>
                )}
              </NavLink>
            );
          })}
        </div>

        {/* Telemetry Deep-Dive */}
        <div className="space-y-1 pt-2 border-t border-border/50">
          {(!sidebarCollapsed || mobileMenuOpen) && (
            <div className="px-3 pb-1.5 text-[10px] font-mono font-bold uppercase text-text-muted tracking-wider">
              Investigation
            </div>
          )}
          {telemetryNavItems.filter(item => canOperate || item.path !== '/system-health').map((item) => {
            const Icon = item.icon;
            const isCollapsed = sidebarCollapsed && !mobileMenuOpen;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={() => setMobileMenuOpen(false)}
                aria-label={item.label}
                title={isCollapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `flex items-center text-sm transition-colors group relative ${
                    isCollapsed ? 'justify-center p-2.5' : 'justify-between px-3 py-2'
                  } ${
                    isActive
                      ? 'font-semibold'
                      : 'text-text-secondary hover:text-text-primary hover:bg-raised/50'
                  }`
                }
              >
                <div className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  {(!isCollapsed) && <span className="truncate">{item.label}</span>}
                </div>
              </NavLink>
            );
          })}
        </div>
      </nav>

    </div>
  );

  return (
    <>
      {/* Desktop Persistent Sidebar */}
      <aside
        className={`console-sidebar hidden md:block border-r border-border h-full transition-[width] duration-200 z-30 shrink-0 ${
          sidebarCollapsed ? 'w-16' : 'w-56'
        }`}
      >
        {content}
      </aside>

      <dialog ref={drawer} className="console-sidebar console-drawer" aria-label="Navigation"
        onClose={() => setMobileMenuOpen(false)}
        onClick={event => { if (event.target === event.currentTarget) setMobileMenuOpen(false); }}>
        {mobileMenuOpen && content}
      </dialog>
    </>
  );
};
