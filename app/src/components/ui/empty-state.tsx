import type { ReactNode } from "react";
import { Panel } from "./panel";

/** The placeholder shown where content will appear, with one line on what to do. */
export function EmptyState({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <Panel variant="dashed" className="grid h-full min-h-64 place-items-center p-8 text-center">
      <div className="max-w-sm space-y-2">
        <p className="font-medium">{title}</p>
        {children && <div className="text-label text-ink-2">{children}</div>}
      </div>
    </Panel>
  );
}
