import type { ReactNode } from "react";
import { cx } from "./cx";

/**
 * A short explanation shown above `children` on hover. The text stays in the document (only faded out), so screen
 * readers announce it with the element; it is a convenience for pointer users, never the only place the fact appears.
 * An ancestor that clips overflow will clip it too.
 */
export function Tooltip({ content, children, className }: { content: ReactNode; children: ReactNode; className?: string }) {
  return (
    <span className={cx("group/tip relative z-10 inline-flex", className)}>
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 w-max max-w-64 -translate-x-1/2 rounded-control border border-hairline-strong bg-raised px-3 py-2 text-left text-caption text-ink opacity-0 shadow-paper transition-opacity duration-150 group-hover/tip:opacity-100"
      >
        {content}
      </span>
    </span>
  );
}
