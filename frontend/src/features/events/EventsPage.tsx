import { QueryError } from '../../components/QueryError';
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../services/api';
import { EventEnvelope } from '../../types';
import { Eye, X, Copy, Check, Search } from 'lucide-react';

export const EventsPage: React.FC = () => {
  const [serviceFilter, setServiceFilter] = useState<string>('');
  const [severityFilter, setSeverityFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [page, setPage] = useState<number>(0);
  const [selectedEvent, setSelectedEvent] = useState<EventEnvelope | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['events', serviceFilter, severityFilter, '', searchQuery, page],
    queryFn: () =>
      api.getEvents({
        service: serviceFilter || undefined,
        severity: severityFilter || undefined,
        search: searchQuery || undefined,
        page,
        size: 20,
      }),
    refetchInterval: 3500,
  });

  const events = data?.content || [];
  const totalPages = data?.totalPages || 0;

  const copyJson = (obj: any) => {
    navigator.clipboard.writeText(JSON.stringify(obj, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (isError && !data) return <QueryError resource="events" retry={() => void refetch()} />;
  return (
    <div className="space-y-6">
      {isError && <p role="status" className="text-sm text-warning">Refresh failed. Showing the last available data.</p>}
      {/* Title & Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-text-primary tracking-tight">Telemetry Events Stream</h1>
          <p className="text-xs text-text-muted mt-0.5">
            Normalized distributed telemetry events passing through the ingestion pipeline
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-mono">
            <Search className="w-3.5 h-3.5 text-text-muted" />
            <input
              type="text"
              aria-label="Search message" placeholder="Search message..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(0);
              }}
              className="bg-transparent text-text-primary outline-none text-xs font-mono w-32 placeholder:text-text-muted"
            />
          </div>

          <input
            type="text"
            aria-label="Service" placeholder="Service..."
            value={serviceFilter}
            onChange={(e) => {
              setServiceFilter(e.target.value);
              setPage(0);
            }}
            className="px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-mono text-text-primary outline-none focus:border-accent-primary w-28 placeholder:text-text-muted"
          />

          <select aria-label="Severity filter" value={severityFilter}
            onChange={(e) => {
              setSeverityFilter(e.target.value);
              setPage(0);
            }}
            className="px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-mono text-text-primary outline-none cursor-pointer"
          >
            <option value="">All Severities</option>
            <option value="INFO">INFO</option>
            <option value="WARN">WARN</option>
            <option value="ERROR">ERROR</option>
            <option value="CRITICAL">CRITICAL</option>
          </select>
        </div>
      </div>

      {/* Events Table */}
      <div className="rounded-xl bg-surface border border-border overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-raised text-text-muted border-b border-border uppercase text-[10px]">
              <tr>
                <th className="py-3 px-4 font-semibold">Event ID</th>
                <th className="py-3 px-4 font-semibold">Service</th>
                <th className="py-3 px-4 font-semibold">Severity</th>
                <th className="py-3 px-4 font-semibold">Event Type</th>
                <th className="py-3 px-4 font-semibold">Trace ID</th>
                <th className="py-3 px-4 font-semibold">Message</th>
                <th className="py-3 px-4 font-semibold">Occurred At</th>
                <th className="py-3 px-4 font-semibold text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-text-muted">
                    Streaming telemetry events...
                  </td>
                </tr>
              ) : events.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-text-muted">
                    No telemetry events found matching current criteria.
                  </td>
                </tr>
              ) : (
                events.map((ev) => (
                  <tr key={ev.eventId} className="hover:bg-raised/50 transition-colors">
                    <td className="py-3 px-4 text-text-primary truncate max-w-[120px] font-bold">{ev.eventId}</td>
                    <td className="py-3 px-4 font-bold text-accent-secondary">{ev.service}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`badge ${
                          ev.severity === 'CRITICAL'
                            ? 'badge-critical'
                            : ev.severity === 'ERROR'
                            ? 'badge-warning'
                            : ev.severity === 'WARN'
                            ? 'badge-warning'
                            : 'badge-info'
                        }`}
                      >
                        {ev.severity}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-text-muted">{ev.eventType}</td>
                    <td className="py-3 px-4 text-accent-primary truncate max-w-[100px]">
                      {ev.traceId || '—'}
                    </td>
                    <td className="py-3 px-4 text-text-primary font-sans text-xs truncate max-w-xs">{ev.message}</td>
                    <td className="py-3 px-4 text-text-muted whitespace-nowrap text-[11px]">
                      {new Date(ev.occurredAt).toLocaleTimeString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => setSelectedEvent(ev)}
                        className="px-2.5 py-1 rounded-lg bg-raised hover:bg-border text-text-primary transition-colors inline-flex items-center gap-1 text-[11px]"
                      >
                        <Eye className="w-3 h-3" /> Raw
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {totalPages > 1 && (
          <div className="p-3 border-t border-border flex items-center justify-between text-xs font-mono text-text-muted">
            <span>
              Page {page + 1} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="px-3 py-1 rounded-lg bg-raised border border-border disabled:opacity-40 hover:bg-surface text-text-primary"
              >
                Previous
              </button>
              <button
                disabled={page >= totalPages - 1}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 rounded-lg bg-raised border border-border disabled:opacity-40 hover:bg-surface text-text-primary"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Detail Drawer Modal */}
      {selectedEvent && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-surface border border-border rounded-xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl">
            <div className="p-4 border-b border-border flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-text-primary text-sm font-mono">
                  Payload Drawer: {selectedEvent.eventId}
                </h3>
                <span className="text-xs text-text-muted font-mono">
                  Service: {selectedEvent.service} | Environment: {selectedEvent.environment}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => copyJson(selectedEvent)}
                  className="p-1.5 rounded-lg bg-raised border border-border text-text-muted hover:text-text-primary"
                  title="Copy JSON"
                >
                  {copied ? <Check className="w-4 h-4 text-success" /> : <Copy className="w-4 h-4" />}
                </button>
                <button
                  onClick={() => setSelectedEvent(null)}
                  className="p-1.5 rounded-lg bg-raised border border-border text-text-muted hover:text-text-primary"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto flex-1 font-mono text-xs">
              <pre className="p-4 rounded-lg bg-raised text-text-primary border border-border overflow-x-auto">
                {JSON.stringify(selectedEvent, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
