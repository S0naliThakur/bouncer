import { cx } from "../ui/cx";

/** The instruction as it was sent: mono, line breaks kept. `clamped` shortens long text where space is tight. */
export function InvoiceText({ text, clamped = false }: { text: string; clamped?: boolean }) {
  return <p className={cx("font-mono text-label whitespace-pre-line wrap-anywhere text-ink-2", clamped && "line-clamp-4")}>{text}</p>;
}
