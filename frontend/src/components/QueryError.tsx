type Props = { resource: string; retry: () => void };

export function QueryError({ resource, retry }: Props) {
  return (
    <section role="alert" className="p-5 rounded-xl border border-border bg-surface text-text-primary">
      <h2 className="font-semibold">Could not load {resource}</h2>
      <button type="button" onClick={retry} className="mt-3 text-accent-primary hover:underline">Retry</button>
    </section>
  );
}
