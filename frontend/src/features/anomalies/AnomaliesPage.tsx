import { QueryError } from '../../components/QueryError';
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../services/api';
import { Anomaly } from '../../types';
import { Eye, X, Copy, Check } from 'lucide-react';

export const AnomaliesPage: React.FC = () => {
  const [page, setPage] = useState<number>(0);
  const [selectedAnomaly, setSelectedAnomaly] = useState<Anomaly | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['anomalies', page],
    queryFn: () => api.getAnomalies(page, 20),
    refetchInterval: 3500,
  });

  const anomalies = data?.content || [];
  const totalPages = data?.totalPages || 0;

  const copyJson = (obj: any) => {
    navigator.clipboard.writeText(JSON.stringify(obj, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (isError && !data) return <QueryError resource="anomalies" retry={() => void refetch()} />;
  return (
    <div className="space-y-6">
      {isError && <p role="status" className="text-sm text-warning">Refresh failed. Showing the last available data.</p>}
      {/* Title */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-text-primary tracking-tight">Statistical Anomaly Registry</h1>
          <p className="text-xs text-text-muted mt-0.5">
            Real-time metric deviations evaluated via rolling Z-Score & EWMA window detectors
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-text-muted">
          <span className="w-2 h-2 rounded-full bg-warning animate-pulse" />
          Detector: <span className="text-text-primary font-semibold">v1.2.0-statistical</span>
        </div>
      </div>

      {/* Anomalies Table */}
      <div className="rounded-xl bg-surface border border-border overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-raised text-text-muted border-b border-border uppercase text-[10px]">
              <tr>
                <th className="py-3 px-4 font-semibold">Anomaly ID</th>
                <th className="py-3 px-4 font-semibold">Microservice</th>
                <th className="py-3 px-4 font-semibold">Metric</th>
                <th className="py-3 px-4 font-semibold">Observed Value</th>
                <th className="py-3 px-4 font-semibold">Baseline Mean</th>
                <th className="py-3 px-4 font-semibold">Z-Score Deviation</th>
                <th className="py-3 px-4 font-semibold">Detection Window</th>
                <th className="py-3 px-4 font-semibold text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-text-muted">
                    Loading anomaly detections...
                  </td>
                </tr>
              ) : anomalies.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-12 text-text-muted">
                    No statistical anomalies detected. All services operating inside normal sigma bands.
                  </td>
                </tr>
              ) : (
                anomalies.map((a) => (
                  <tr key={a.id} className="hover:bg-raised/50 transition-colors">
                    <td className="py-3 px-4 text-text-primary font-bold">{a.id}</td>
                    <td className="py-3 px-4 font-bold text-accent-secondary">{a.service}</td>
                    <td className="py-3 px-4 text-text-muted">{a.metric}</td>
                    <td className="py-3 px-4 text-critical font-bold">{a.observed}</td>
                    <td className="py-3 px-4 text-text-muted">{a.baseline}</td>
                    <td className="py-3 px-4">
                      <span className="badge badge-warning">
                        +{a.score}σ
                      </span>
                    </td>
                    <td className="py-3 px-4 text-text-muted whitespace-nowrap text-[11px]">
                      {new Date(a.windowStart).toLocaleTimeString()} – {new Date(a.windowEnd).toLocaleTimeString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => setSelectedAnomaly(a)}
                        className="px-2.5 py-1 rounded-lg bg-raised hover:bg-border text-text-primary transition-colors inline-flex items-center gap-1 text-[11px]"
                      >
                        <Eye className="w-3 h-3" /> Config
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

      {/* Drawer / Inspection Modal */}
      {selectedAnomaly && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-surface border border-border rounded-xl w-full max-w-xl max-h-[85vh] flex flex-col shadow-2xl">
            <div className="p-4 border-b border-border flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-text-primary text-sm font-mono">
                  Detector Metadata: {selectedAnomaly.id}
                </h3>
                <span className="text-xs text-text-muted font-mono">
                  {selectedAnomaly.service} • {selectedAnomaly.metric}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => copyJson(selectedAnomaly)}
                  className="p-1.5 rounded-lg bg-raised border border-border text-text-muted hover:text-text-primary"
                  title="Copy JSON"
                >
                  {copied ? <Check className="w-4 h-4 text-success" /> : <Copy className="w-4 h-4" />}
                </button>
                <button
                  onClick={() => setSelectedAnomaly(null)}
                  className="p-1.5 rounded-lg bg-raised border border-border text-text-muted hover:text-text-primary"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 space-y-4 font-mono text-xs overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-lg bg-raised border border-border">
                  <span className="text-text-muted block text-[10px]">Observed Value</span>
                  <span className="text-critical text-base font-bold">{selectedAnomaly.observed}</span>
                </div>
                <div className="p-3 rounded-lg bg-raised border border-border">
                  <span className="text-text-muted block text-[10px]">Baseline Mean</span>
                  <span className="text-text-primary text-base font-bold">{selectedAnomaly.baseline}</span>
                </div>
                <div className="p-3 rounded-lg bg-raised border border-border">
                  <span className="text-text-muted block text-[10px]">Z-Score Deviation</span>
                  <span className="text-warning text-base font-bold">+{selectedAnomaly.score}σ</span>
                </div>
                <div className="p-3 rounded-lg bg-raised border border-border">
                  <span className="text-text-muted block text-[10px]">Detector Engine</span>
                  <span className="text-accent-primary text-base font-bold">{selectedAnomaly.detectorVersion}</span>
                </div>
              </div>

              <div>
                <span className="text-text-muted block text-[11px] mb-1">Threshold Configuration</span>
                <pre className="p-3 rounded-lg bg-raised border border-border text-text-primary overflow-x-auto">
                  {selectedAnomaly.thresholdConfig}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
