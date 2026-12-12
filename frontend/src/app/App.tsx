import React, { lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RealtimeStreamProvider } from '../hooks/useRealtimeStream';
import { AccessProvider, OperationsPage } from '../hooks/useAccess';
import { Layout } from '../components/layout/Layout';
import { DashboardPage } from '../features/dashboard/DashboardPage';
const IncidentsPage = lazy(() => import('../features/incidents/IncidentsPage').then(module => ({ default: module.IncidentsPage })));
const IncidentDetailPage = lazy(() => import('../features/incidents/IncidentDetailPage').then(module => ({ default: module.IncidentDetailPage })));
const EventsPage = lazy(() => import('../features/events/EventsPage').then(module => ({ default: module.EventsPage })));
const AnomaliesPage = lazy(() => import('../features/anomalies/AnomaliesPage').then(module => ({ default: module.AnomaliesPage })));
const ServicesPage = lazy(() => import('../features/services/ServicesPage').then(module => ({ default: module.ServicesPage })));
const ServiceDetailPage = lazy(() => import('../features/services/ServiceDetailPage').then(module => ({ default: module.ServiceDetailPage })));
const TopologyPage = lazy(() => import('../features/topology/TopologyPage').then(module => ({ default: module.TopologyPage })));
const AnalyticsPage = lazy(() => import('../features/analytics/AnalyticsPage').then(module => ({ default: module.AnalyticsPage })));
const SimulatorPage = lazy(() => import('../features/simulator/SimulatorPage').then(module => ({ default: module.SimulatorPage })));
const SystemHealthPage = lazy(() => import('../features/systemhealth/SystemHealthPage').then(module => ({ default: module.SystemHealthPage })));
const SettingsPage = lazy(() => import('../features/settings/SettingsPage').then(module => ({ default: module.SettingsPage })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 4000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <AccessProvider>
      <RealtimeStreamProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Layout />}>
              <Route index element={<Navigate to="/dashboard" replace />} />
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="incidents" element={<IncidentsPage />} />
              <Route path="incidents/:id" element={<IncidentDetailPage />} />
              <Route path="events" element={<EventsPage />} />
              <Route path="anomalies" element={<AnomaliesPage />} />
              <Route path="services" element={<ServicesPage />} />
              <Route path="services/:name" element={<ServiceDetailPage />} />
              <Route path="topology" element={<TopologyPage />} />
              <Route path="analytics" element={<AnalyticsPage />} />
              <Route path="simulator" element={<OperationsPage><SimulatorPage /></OperationsPage>} />
              <Route path="system-health" element={<OperationsPage><SystemHealthPage /></OperationsPage>} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </RealtimeStreamProvider>
      </AccessProvider>
    </QueryClientProvider>
  );
};
