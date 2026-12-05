import { copy } from "@/content/copy";
import { presets, type Preset } from "@/lib/presets";
import { Chip } from "../ui/chip";

/** Ready-made messages (DESIGN.md "Behaviour"): picking one puts it in the message box; nothing is sent until Send. */
export function PresetList({
  activeId,
  disabled,
  onPick,
}: {
  activeId: string | null;
  disabled: boolean;
  onPick: (p: Preset) => void;
}) {
  return (
    <div role="group" aria-labelledby="presets-title" className="flex flex-wrap items-center gap-2">
      <h2 id="presets-title" className="eyebrow mr-2">
        {copy.tryConsole.presetsTitle}
      </h2>
      {presets.map((p) => (
        <Chip key={p.id} active={activeId === p.id} disabled={disabled} title={p.expect} onClick={() => onPick(p)}>
          {p.label}
        </Chip>
      ))}
    </div>
  );
}
