import type { ReactNode } from "react";
import { cx } from "./cx";

/** Every page starts with this: optional eyebrow, one title, one line of context. */
export function PageHeader({
  eyebrow,
  title,
  description,
  monoTitle = false,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** For titles that are identifiers, such as an ENS name: mono and in their own case. */
  monoTitle?: boolean;
}) {
  return (
    <header className="space-y-3">
      {eyebrow && <div className="eyebrow">{eyebrow}</div>}
      <h1 className={cx(monoTitle ? "font-mono text-title font-semibold wrap-anywhere" : "font-display text-display uppercase")}>{title}</h1>
      {description && <div className="max-w-2xl text-lead text-ink-2">{description}</div>}
    </header>
  );
}

/** The home page headline: display type, uppercase, the last line in the accent. */
export function HeroTitle({ lines }: { lines: readonly string[] }) {
  return (
    <h1 className="font-display text-hero text-balance uppercase">
      {lines.map((line, i) => (
        <span key={line} className={cx("block", i === lines.length - 1 && "text-accent")}>
          {line}
        </span>
      ))}
    </h1>
  );
}

/** A titled block within a page, with an optional line on what it is for. */
export function Section({
  title,
  description,
  aside,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-5">
      <header className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-title uppercase">{title}</h2>
          {aside && <span className="text-caption text-ink-3">{aside}</span>}
        </div>
        {description && <div className="max-w-2xl text-body text-ink-2">{description}</div>}
      </header>
      {children}
    </section>
  );
}
