import { createContext, createElement, PropsWithChildren, useContext, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useUiStore } from '../stores/useUiStore';
import { SseMessage } from '../types';

export type ConnectionStatus = 'CONNECTED' | 'CONNECTING' | 'DISCONNECTED';
interface StreamState {
  status: ConnectionStatus;
  reconnecting?: boolean;
  lastGap?: number;
  recentEvents: SseMessage[];
  lastEventAt: string | null;
}

const StreamContext = createContext<StreamState | null>(null);
const eventTypes = [
  'CONNECTED', 'HEARTBEAT', 'EVENT_INGESTED', 'EVENT_NORMALIZED', 'ANOMALY_DETECTED', 'INCIDENT_CREATED',
  'INCIDENT_UPDATED', 'INCIDENT_ACKNOWLEDGED', 'INCIDENT_INVESTIGATING', 'INCIDENT_RESOLVED', 'INCIDENT_REOPENED',
];
const queryFamilies = ['incidents', 'incident', 'services', 'service', 'events', 'anomalies', 'analytics'];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function affectedServices(value: unknown): string[] {
  // Pipeline incidents contain a JSON column. Lifecycle DTOs contain an array.
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return []; }
  }
  return Array.isArray(value) ? value.filter((name): name is string => typeof name === 'string') : [];
}

export function RealtimeStreamProvider({ children }: PropsWithChildren) {
  const client = useQueryClient();
  const interval = useUiStore(preferences => preferences.refreshInterval);
  const [recovering, setRecovering] = useState(false);
  useEffect(() => {
    if (!recovering) return;
    const timer = window.setInterval(() => {
      void client.refetchQueries({
        type: 'active', predicate: query => queryFamilies.includes(String(query.queryKey[0])),
      }, { cancelRefetch: false });
    }, interval * 1000);
    return () => window.clearInterval(timer);
  }, [client, interval, recovering]);
  const sequence = useRef(0);
  const [state, setState] = useState<StreamState>({ status: 'CONNECTING', recentEvents: [], lastEventAt: null });

  useEffect(() => {
    let active = true;
    let interrupted = false;
    let delay = 1000;
    let retry: number | undefined;
    let watchdog: number | undefined;
    let activity: (() => void) | undefined;
    let flush: number | undefined;
    let disconnect: (() => void) | undefined;
    const families = new Set<string>();
    const incidents = new Set<string>();
    const services = new Set<string>();

    function scheduleRefresh(delayMs = 600) {
      if (flush !== undefined) return;
      flush = window.setTimeout(() => {
        flush = undefined;
        const roots = new Set(families);
        const incidentIds = new Set(incidents);
        const serviceNames = new Set(services);
        families.clear();
        incidents.clear();
        services.clear();
        void client.invalidateQueries({
          predicate: ({ queryKey: [root, id] }) =>
            roots.has(String(root)) || (root === 'incident' && incidentIds.has(String(id))) ||
            (root === 'service' && serviceNames.has(String(id))),
          refetchType: 'active',
        }, { cancelRefetch: false });
      }, delayMs);
    }

    function receive(event: MessageEvent) {
      let data: unknown;
      try { data = JSON.parse(event.data); } catch { return; }
      if (!isObject(data)) return;
      const type = event.type;
      const now = new Date().toISOString();
      if (type === 'CONNECTED' && data.status === 'CONNECTED') {
        activity?.();
        setState(prev => ({ ...prev, lastEventAt: now }));
        return;
      }
      if (data.type !== type || typeof data.eventId !== 'string' || !isObject(data.payload)) return;
      activity?.();
      if (type === 'HEARTBEAT') {
        setState(prev => ({ ...prev, lastEventAt: now }));
        return;
      }
      if (type === 'CONNECTED') return;

      const payload = data.payload;
      if (type === 'EVENT_NORMALIZED') {
        families.add('events');
        families.add('analytics');
        families.add('services');
        if (typeof payload.service === 'string') services.add(payload.service);
        scheduleRefresh(2500);
        return;
      }
      const message: SseMessage = {
        messageId: ++sequence.current, eventId: data.eventId, type, payload,
        timestamp: typeof data.timestamp === 'string' && Number.isFinite(Date.parse(data.timestamp)) ? data.timestamp : now,
      };
      setState(prev => ({ ...prev, recentEvents: [message, ...prev.recentEvents.slice(0, 49)], lastEventAt: now }));
      if (type === 'EVENT_INGESTED') return;
      families.add('analytics');
      if (type.startsWith('INCIDENT_')) {
        families.add('incidents');
        families.add('services');
        incidents.add(message.eventId);
        const names = affectedServices(payload.affectedServices);
        if (!names.length) families.add('service');
        names.forEach(name => services.add(name));
      } else {
        families.add('anomalies');
        families.add('services');
        if (typeof payload.service === 'string') services.add(payload.service);
        else families.add('service');
      }
      scheduleRefresh();
    }

    function connect() {
      if (!active) return;
      setState(prev => ({ ...prev, status: 'CONNECTING', reconnecting: interrupted }));
      const source = new EventSource('/api/stream');
      eventTypes.forEach(type => source.addEventListener(type, receive));
      disconnect = () => {
        window.clearTimeout(watchdog);
        activity = undefined;
        source.onopen = null;
        source.onerror = null;
        eventTypes.forEach(type => source.removeEventListener(type, receive));
        source.close();
        disconnect = undefined;
      };
      source.onopen = () => {
        activity?.();
        setState(prev => ({ ...prev, status: 'CONNECTED', reconnecting: false }));
        setRecovering(false);
        delay = 1000;
        if (interrupted) {
          setState(prev => ({ ...prev, lastGap: Date.now() }));
          queryFamilies.forEach(root => families.add(root));
          scheduleRefresh();
          interrupted = false;
        }
      };
      const lost = () => {
        if (!active || !disconnect) return;
        disconnect?.();
        interrupted = true;
        setRecovering(true);
        setState(prev => ({ ...prev, status: 'DISCONNECTED' }));
        retry = window.setTimeout(connect, delay);
        delay = Math.min(16000, delay * 2);
      };
      source.onerror = lost;
      activity = () => {
        window.clearTimeout(watchdog);
        watchdog = window.setTimeout(lost, 45000);
      };
      activity();
    }

    // Strict Mode replays setup and cleanup synchronously before this job runs.
    queueMicrotask(connect);
    return () => {
      active = false;
      window.clearTimeout(retry);
      window.clearTimeout(flush);
      disconnect?.();
    };
  }, [client]);

  return createElement(StreamContext.Provider, { value: state }, children);
}

export function useRealtimeStream() {
  const state = useContext(StreamContext);
  if (!state) throw new Error('useRealtimeStream requires RealtimeStreamProvider');
  return state;
}
