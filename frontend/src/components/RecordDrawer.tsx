import { useLayoutEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Copy, X } from 'lucide-react';
import { api } from '../services/api';
import { ServiceLinks, metricName, measurement, Signal } from './Signals';
import { QueryError } from './QueryError';

export function RecordDrawer({ id, kind, close }: { id: string; kind: 'event' | 'anomaly'; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [feedback, setFeedback] = useState('');
  const { data, isError, refetch } = useQuery({
    queryKey: ['record',kind,id],
    queryFn: async () => kind === 'event' ? await api.getEventById(id) : await api.getAnomalyById(id),
    staleTime: Infinity,
  });
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(data,null,2));
      setFeedback('Copied');
    } catch { setFeedback('Copy failed. Select the JSON below.'); }
  }
  return <dialog ref={dialog} className="record-drawer" aria-labelledby="record-title"
    onCancel={e => { e.preventDefault(); close(); }}
    onClick={e => { if (e.target === e.currentTarget) close(); }}>
    <div>
      <header>
        <h2 id="record-title">{kind === 'event' ? 'Event payload' : 'Anomaly evidence'}</h2>
        <button className="console-icon-button" aria-label="Close inspection" onClick={close}><X size={18}/></button>
      </header>
      <code>{id}</code>
      {isError ? <QueryError resource={kind} retry={() => void refetch()} /> : !data ? <p role="status">Loading record…</p> : <>
        {'metric' in data ? <>
          <h3>{metricName(data.metric)} · {measurement(data.metric,data.observed)}</h3>
          <p>Baseline {measurement(data.metric,data.baseline)} · Z-score {data.score}σ</p>
          <p>Detector window<br/>{new Date(data.windowStart).toLocaleString()} – {new Date(data.windowEnd).toLocaleString()}</p>
          <p>{data.detectorVersion}</p><pre>{data.thresholdConfig}</pre>
        </> : <>
          <h3><Signal value={data.severity}/> {data.eventType}</h3>
          <p>{data.message}</p>
          <p>Occurred {new Date(data.occurredAt).toLocaleString()} · {data.environment}</p>
          {data.traceId && <code>Trace {data.traceId}</code>}
        </>}
        <ServiceLinks service={data.service}/>
        <button className="console-link" onClick={copy}><Copy size={14}/>Copy JSON</button>
        <span role="status">{feedback}</span>
        <pre>{JSON.stringify(data,null,2)}</pre>
      </>}
    </div>
  </dialog>;
}
