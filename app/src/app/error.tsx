"use client";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { copy } from "@/content/copy";

const t = copy.states;

/**
 * Shown when a page fails while rendering (database or RPC down). Never shows the raw error (DESIGN.md); the digest
 * matches the server log line, so a report can be traced.
 */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <EmptyState title={t.errorTitle}>
      <p>{t.errorBody}</p>
      <div className="mt-4 flex flex-col items-center gap-2">
        <Button variant="primary" onClick={reset}>
          {t.errorRetry}
        </Button>
        {error.digest && <span className="font-mono text-caption text-ink-3">{t.errorReference(error.digest)}</span>}
      </div>
    </EmptyState>
  );
}
