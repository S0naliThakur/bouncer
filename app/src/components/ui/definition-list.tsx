import type { ReactNode } from "react";

/** A titled list of label → value pairs, as used in the payment detail columns. */
export function DefinitionList({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <h3 className="eyebrow mb-2">{title}</h3>
      <dl className="text-label">{children}</dl>
    </section>
  );
}

export function Definition({ term, children }: { term: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-hairline py-2 first:border-t-0">
      <dt className="shrink-0 whitespace-nowrap text-ink-3">{term}</dt>
      <dd className="min-w-0 text-right wrap-anywhere text-ink">{children}</dd>
    </div>
  );
}
