import type { ReactNode } from "react";
import { Arrow } from "./icons";

/** A link that leaves the app (block explorer and the like): mono, opens in a new tab. */
export function ExternalLink({ href, children, withArrow = false }: { href: string; children: ReactNode; withArrow?: boolean }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="relative z-10 inline-flex items-center gap-0.5 font-mono text-caption text-link hover:underline">
      {children}
      {withArrow && <Arrow />}
    </a>
  );
}
