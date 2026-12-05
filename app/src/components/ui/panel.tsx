import type { ComponentPropsWithoutRef, ElementType } from "react";
import { cx } from "./cx";

type PanelProps<T extends ElementType> = {
  as?: T;
  /** `dashed` marks an empty or placeholder area. */
  variant?: "solid" | "dashed";
  /** Inner padding; off for panels that hold a table or a list edge to edge. */
  padded?: boolean;
} & Omit<ComponentPropsWithoutRef<T>, "as">;

/** The one surface in the system: a flat white panel with a hairline border (DESIGN.md "Shape"). */
export function Panel<T extends ElementType = "div">({ as, variant = "solid", padded = false, className, ...rest }: PanelProps<T>) {
  const Tag = (as ?? "div") as ElementType;
  return (
    <Tag
      className={cx(
        "rounded-panel",
        variant === "solid" ? "border border-hairline bg-surface" : "border border-dashed border-hairline-strong",
        padded && "p-5",
        className,
      )}
      {...rest}
    />
  );
}
