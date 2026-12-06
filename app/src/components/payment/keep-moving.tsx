"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { api } from "@/lib/routes";
import { polling } from "@/lib/settings";

/**
 * For server-rendered pages that show payments still on their way. The pipeline only advances when a payment's
 * status is polled, so while `ids` is non-empty this polls each one, which advances it, then re-renders the page.
 * The page passes the ids that are still moving; once none are, it renders nothing and polls nothing.
 */
export function KeepMoving({ ids }: { ids: string[] }) {
  const router = useRouter();
  const key = ids.join(",");
  useEffect(() => {
    if (!key) return;
    // Repeats while the same payments are still moving: a re-render with unchanged ids does not restart the effect.
    let busy = false;
    const timer = setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        await Promise.allSettled(key.split(",").map((id) => fetch(api.payment(id), { cache: "no-store" })));
        router.refresh();
      } finally {
        busy = false;
      }
    }, polling.intervalMs);
    return () => clearInterval(timer);
  }, [key, router]);
  return null;
}
