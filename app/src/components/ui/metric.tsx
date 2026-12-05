import type { ReactNode } from "react";
import { toneText, type Tone } from "./badge";
import { cx } from "./cx";
import { Panel } from "./panel";

/** One headline number, large, with up to three supporting counts (`Stat` children) in an even row beneath it. */
export function FeatureMetric({ label, value, tone = "pass", children }: { label: ReactNode; value: number; tone?: Tone; children?: ReactNode }) {
  return (
    <Panel as="dl" className="divide-y divide-hairline">
      <div className="p-6">
        <dt className="eyebrow">{label}</dt>
        <dd className={cx("num mt-3 font-display text-figure", toneText[tone])}>{value.toLocaleString("en-US")}</dd>
      </div>
      {children && <div className="grid grid-cols-3 divide-x divide-hairline">{children}</div>}
    </Panel>
  );
}

/** A supporting count: the number over a short label. */
export function Stat({ label, value, tone = "neutral" }: { label: ReactNode; value: number; tone?: Tone }) {
  return (
    <div className="flex flex-col-reverse gap-1 px-6 py-4">
      <dt className="text-caption text-ink-3">{label}</dt>
      <dd className={cx("num font-mono text-title font-medium", tone === "neutral" ? "text-ink" : toneText[tone])}>{value.toLocaleString("en-US")}</dd>
    </div>
  );
}
