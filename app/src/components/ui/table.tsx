import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "./cx";
import { Panel } from "./panel";

/** `secondary` columns are hidden on narrow screens, so the columns that answer "what happened" stay visible. */
export type Column = { key: string; label: ReactNode; align?: "start" | "end"; width?: string; secondary?: boolean };

const secondaryClass = "hidden md:table-cell";

/**
 * A data table inside a panel. Header cells are mono eyebrows; numeric columns align right (DESIGN.md "Type").
 * Rows are passed as children so each page decides what a row contains.
 */
export function DataTable({ columns, children, empty }: { columns: Column[]; children: ReactNode; empty?: ReactNode }) {
  const hasRows = Array.isArray(children) ? children.length > 0 : Boolean(children);
  return (
    <Panel className="overflow-x-auto lg:overflow-visible">
      <table className="w-full text-label">
        <thead className="eyebrow text-left">
          <tr className="border-b border-hairline">
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cx("px-4 py-2.5 font-medium", c.align === "end" && "text-right", c.width, c.secondary && secondaryClass)}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {hasRows ? (
            children
          ) : (
            <tr>
              <td colSpan={columns.length} className="px-4 py-10 text-center text-ink-3">
                {empty}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </Panel>
  );
}

/**
 * `interactive` rows highlight on hover and anchor a `RowLink`, which makes the whole row one click target. Other
 * links and hover targets in the row must sit above it (`relative z-10`; `ExternalLink` and `Tooltip` already do).
 */
export function Row({ children, interactive = false }: { children: ReactNode; interactive?: boolean }) {
  return <tr className={cx("border-b border-hairline align-middle last:border-0", interactive && "relative hover:bg-raised")}>{children}</tr>;
}

/** The row's main link, stretched over the whole row (see `Row`). */
export function RowLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="after:absolute after:inset-0 hover:underline">
      {children}
    </Link>
  );
}

export function Cell({
  children,
  align = "start",
  numeric = false,
  muted = false,
  secondary = false,
  className,
}: {
  children: ReactNode;
  align?: "start" | "end";
  /** Amounts and counts: mono, tabular figures. */
  numeric?: boolean;
  muted?: boolean;
  /** Must match the column's `secondary`. */
  secondary?: boolean;
  className?: string;
}) {
  return (
    <td
      className={cx(
        "px-4 py-2.5",
        align === "end" && "text-right",
        numeric && "num font-mono text-caption",
        muted && "text-ink-2",
        secondary && secondaryClass,
        className,
      )}
    >
      {children}
    </td>
  );
}
