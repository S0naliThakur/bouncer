"use client";

import { useEffect, useState } from "react";
import { copy } from "@/content/copy";
import { displayError, throwApiError } from "@/lib/api-error";
import { api } from "@/lib/routes";
import { polling } from "@/lib/settings";
import { isMoving, type PaymentView } from "@/lib/view";

/** Polls a payment while it is still moving, and stops once it reaches a resting state. */
export function usePayment(id: string | null) {
  // Keyed by id, so a new submission never shows the previous payment while its first poll is in flight.
  const [latest, setLatest] = useState<PaymentView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const res = await fetch(api.payment(id), { cache: "no-store" });
        if (!res.ok) await throwApiError(res, copy.tryConsole.loadFailed);
        const p = (await res.json()) as PaymentView;
        if (stopped) return;
        setLatest(p);
        setError(null);
        if (isMoving(p.state)) timer = setTimeout(tick, polling.intervalMs);
      } catch (e) {
        if (stopped) return;
        setError(displayError(e, copy.tryConsole.loadFailed));
        timer = setTimeout(tick, polling.errorIntervalMs);
      }
    };
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [id]);

  return { payment: latest && latest.id === id ? latest : null, error };
}
