import { useSearchParams } from 'react-router-dom';
import { useEffect, useState } from 'react';

export function useFilters() {
  const [params, setParams] = useSearchParams();
  const page = Number(params.get('page'));
  function update(name: string, value: string, replace = true) {
    const next = new URLSearchParams(params);
    if (name !== 'id' && name !== 'page') next.delete('page');
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace, preventScrollReset: true });
  }
  const field = (name: string) => params.get(name) ?? '';
  const current = Number.isSafeInteger(page) && page >= 0 && page <= 100000000 ? page : 0;
  return {
    field, update, page: current,
    setPage: (change: (index: number) => number) => update('page', String(change(current)), false),
    serviceFilter: field('service'), setServiceFilter: (v: string) => update('service', v),
    searchQuery: field('q'), setSearchQuery: (v: string) => update('q', v),
    severityFilter: field('severity'), setSeverityFilter: (v: string) => update('severity', v),
  };
}

export function useDebounced<T>(value: T) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), 250);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}
