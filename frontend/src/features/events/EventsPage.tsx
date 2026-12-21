import { RecordDrawer } from '../../components/RecordDrawer';
import { measurement, metricName, Signal } from '../../components/Signals';
import { useFilters, useDebounced } from '../../hooks/useFilters';
import { Link } from 'react-router-dom';
import { QueryError } from '../../components/QueryError';
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../services/api';
import { Eye, Search } from 'lucide-react';

export const EventsPage: React.FC = () => {
  const { page, setPage, serviceFilter, setServiceFilter, field, update, severityFilter, setSeverityFilter, searchQuery, setSearchQuery } = useFilters();
  const [paused, setPaused] = useState(false);
  const id = field('id');
  const service = useDebounced(serviceFilter);
  const search = useDebounced(searchQuery);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['events', service, severityFilter, '', search, page],
    queryFn: () =>
      api.getEvents({
        service: service || undefined,
        severity: severityFilter || undefined,
        search: search || undefined,
        page,
        size: 20,
      }),
    enabled: !paused && !id,
    refetchInterval: 8000,
  });

  const events = data?.content || [];
  const totalPages = data?.totalPages || 0;

  if (isError && !data && !id) return <QueryError resource="events" retry={() => void refetch()} />;
  return (
    <div className="space-y-6">
      {isError && <p role="status" className="text-sm text-warning">Refresh failed. Showing the last available data.</p>}
      {/* Title & Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-text-primary tracking-tight">Event explorer</h1>
          <p className="text-xs text-text-muted mt-0.5">
            Normalized events ordered by occurrence time
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-mono">
            <Search className="w-3.5 h-3.5 text-text-muted" />
            <input disabled={paused}
              type="text"
              aria-label="Search message" placeholder="Search message..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);

              }}
              className="bg-transparent text-text-primary outline-none text-xs font-mono w-32 placeholder:text-text-muted"
            />
          </div>

          <input disabled={paused}
            type="text"
            aria-label="Service" placeholder="Service..."
            value={serviceFilter}
            onChange={(e) => {
              setServiceFilter(e.target.value);
            }}
            className="px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-mono text-text-primary outline-none focus:border-accent-primary w-28 placeholder:text-text-muted"
          />

          <select disabled={paused} aria-label="Severity filter" value={severityFilter}
            onChange={(e) => {
              setSeverityFilter(e.target.value);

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
      <div className="inspection-tools">
        <button className="console-link" aria-pressed={paused} disabled={!data} onClick={() => setPaused(!paused)}>{paused ? 'Resume updates' : 'Pause updates'}</button>
        <span>{paused ? 'Paused · resume to apply filters' : 'Newest first'} · {data?.totalElements ?? '—'} records</span>
      </div>
      <div className="rounded-xl bg-surface border border-border overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="record-table event-table w-full text-left text-xs font-mono">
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
                    <td className="py-3 px-4 font-bold text-accent-secondary"><Link className="underline" to={'/services/' + encodeURIComponent(ev.service)}>{ev.service}</Link></td>
                    <td className="py-3 px-4">
                      <Signal value={ev.severity}/>
                    </td>
                    <td className="py-3 px-4 text-text-muted">{ev.eventType}</td>
                    <td className="py-3 px-4 text-accent-primary truncate max-w-[100px]">
                      {ev.traceId || '—'}
                    </td>
                    <td className="py-3 px-4 text-text-primary font-sans text-xs truncate max-w-xs">{ev.message}</td>
                    <td className="py-3 px-4 text-text-muted whitespace-nowrap text-[11px]">
                      {new Date(ev.occurredAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => update('id', ev.eventId)}
                        className="px-2.5 py-1 rounded-lg bg-raised hover:bg-border text-text-primary transition-colors inline-flex items-center gap-1 text-[11px]"
                      >
                        <Eye className="w-3 h-3" /> Inspect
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
                disabled={paused || page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="px-3 py-1 rounded-lg bg-raised border border-border disabled:opacity-40 hover:bg-surface text-text-primary"
              >
                Previous
              </button>
              <button
                disabled={paused || page >= totalPages - 1}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 rounded-lg bg-raised border border-border disabled:opacity-40 hover:bg-surface text-text-primary"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {id && <RecordDrawer key={id} kind="event" id={id} close={() => update('id','')}/>}
    </div>
  );
};
