import { Spinner } from "@/components/ui/icons";
import { copy } from "@/content/copy";

/** Shown while a server page reads live data (the guest list and agent pages call Sepolia). */
export default function Loading() {
  return (
    <div role="status" className="flex items-center gap-2 py-16 text-label text-ink-3">
      <Spinner /> {copy.states.loading}
    </div>
  );
}
