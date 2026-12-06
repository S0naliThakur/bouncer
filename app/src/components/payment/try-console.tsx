"use client";

import { useEffect, useRef, useState } from "react";
import { copy } from "@/content/copy";
import { exampleGuest } from "@/lib/presets";
import { displayError, throwApiError } from "@/lib/api-error";
import { api } from "@/lib/routes";
import { instructionChars } from "@/lib/settings";
import { Button } from "../ui/button";
import { Hint, Label, TextArea } from "../ui/field";
import { Notice } from "../ui/notice";
import { PresetList } from "./preset-list";
import { usePayment } from "./use-payment";
import { VerdictCard } from "./verdict-card";

const t = copy.tryConsole;

/**
 * Send the assistant a message and watch it go through: what was sent, what the assistant believed, what the chain
 * did. The public version offers ready-made messages that fill the box, to read or edit before sending; the guardian
 * version is a plain request form whose payments can be auto-approved.
 */
export function TryConsole({ mode = "public", account }: { mode?: "public" | "owner"; account?: string }) {
  const owner = mode === "owner";
  // A request page for one account: no demo presets, and the message goes to that account.
  const forAccount = !owner && account !== undefined;
  const [text, setText] = useState("");
  const [activePreset, setActivePreset] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [id, setId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { payment, error: pollError } = usePayment(id);
  const resultRef = useRef<HTMLDivElement>(null);

  // The result sits below the controls; bring it into view when a submission starts and it is off-screen.
  useEffect(() => {
    const el = resultRef.current;
    if (!submitting || !el) return;
    if (el.getBoundingClientRect().top > window.innerHeight) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [submitting]);

  async function submit(body: string) {
    setSubmitting(true);
    setError(null);
    setId(null);
    setSent(body.trim());
    try {
      const res = await fetch(owner ? api.invoices : api.tryPayment, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(forAccount ? { text: body, account } : { text: body }),
      });
      if (!res.ok) await throwApiError(res, t.failed);
      const data = (await res.json()) as { id?: string };
      if (!data.id) throw new Error("response had no id");
      setId(data.id);
    } catch (e) {
      setError(displayError(e, t.failed));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {!owner && !forAccount && (
        <PresetList
          activeId={activePreset}
          disabled={submitting}
          onPick={(p) => {
            setText(p.text);
            setActivePreset(p.id);
          }}
        />
      )}
      <form
        className="max-w-3xl space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(text);
        }}
      >
        <Label htmlFor="instruction">{owner ? t.ownerLabel : t.customLabel}</Label>
        <TextArea
          id="instruction"
          rows={owner ? 8 : 6}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setActivePreset(null);
          }}
          maxLength={owner ? instructionChars.ownerMax : instructionChars.publicMax}
          placeholder={owner ? t.ownerPlaceholder : forAccount ? copy.ask.placeholder(exampleGuest) : t.customPlaceholder(exampleGuest)}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Hint>{owner ? t.ownerHint : t.publicHint}</Hint>
          <Button type="submit" variant="primary" disabled={submitting || text.trim().length < instructionChars.min}>
            {submitting ? t.submitting : owner ? t.submitOwner : t.submitPublic}
          </Button>
        </div>
      </form>
      {error && <Notice tone="refuse">{error}</Notice>}

      <div ref={resultRef} aria-live="polite" className="scroll-mt-4 space-y-3">
        {pollError && <Notice tone="hold">{pollError}</Notice>}
        <VerdictCard payment={payment} instruction={payment?.instruction ?? sent} mode={forAccount ? "owner" : mode} />
      </div>
    </div>
  );
}
