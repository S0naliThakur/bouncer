import type { ReactNode } from "react";
import { cx } from "./cx";

/**
 * A printed receipt on paper: header, sections split by dashed rules, a total, a footer line and an optional stamp.
 * It sets the paper theme, so anything inside (definition lists, links, colours) restyles itself for paper.
 */
export function Receipt({
  title,
  meta,
  total,
  footer,
  stamp,
  children,
  className,
}: {
  title: ReactNode;
  meta?: ReactNode;
  /** A <ReceiptTotal>, under a heavy rule after the sections. */
  total?: ReactNode;
  footer?: ReactNode;
  /** A <Stamp size="lg">, placed across the body. */
  stamp?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <article className={cx("theme-paper relative mx-auto w-full max-w-md rotate-1 px-7 py-7 font-mono text-label shadow-paper", className)}>
      <header className="text-center">
        <h2 className="font-semibold tracking-widest uppercase">{title}</h2>
        {meta && <p className="mt-0.5 text-caption text-ink-3">{meta}</p>}
      </header>
      <div className="mt-5 divide-y divide-dashed divide-hairline-strong border-t border-dashed border-hairline-strong">
        {children}
      </div>
      {total}
      {footer && <p className="eyebrow mt-4 text-center">{footer}</p>}
      {stamp && <div className="absolute inset-x-0 top-1/3 flex justify-center">{stamp}</div>}
    </article>
  );
}

/** One block of a receipt, between dashed rules. Holds a DefinitionList or a short line. */
export function ReceiptSection({ children }: { children: ReactNode }) {
  return <div className="py-4">{children}</div>;
}

/** The closing line under a heavy rule. */
export function ReceiptTotal({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t-2 border-ink pt-3 text-title font-bold">
      <span className="uppercase">{label}</span>
      <span className="num">{value}</span>
    </div>
  );
}
