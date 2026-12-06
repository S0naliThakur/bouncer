import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { cx } from "./cx";

export function Label({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="eyebrow block">
      {children}
    </label>
  );
}

/** Multi-line input for pasted text (invoices, emails); mono, so addresses and amounts stay legible. */
export function TextArea({ className, ...rest }: ComponentPropsWithoutRef<"textarea">) {
  return (
    <textarea
      className={cx(
        "w-full resize-y rounded-control border border-hairline-strong bg-surface px-3 py-2 font-mono text-label placeholder:text-ink-3 focus:border-ink focus:outline-none",
        className,
      )}
      {...rest}
    />
  );
}

/** Single-line input; mono, for addresses and amounts. */
export function Input({ className, ...rest }: ComponentPropsWithoutRef<"input">) {
  return (
    <input
      className={cx(
        "w-full rounded-control border border-hairline-strong bg-surface px-3 py-2 font-mono text-label placeholder:text-ink-3 focus:border-ink focus:outline-none",
        className,
      )}
      {...rest}
    />
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return <p className="text-caption text-ink-3">{children}</p>;
}
