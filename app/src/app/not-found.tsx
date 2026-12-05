import Link from "next/link";
import { EmptyState } from "@/components/ui/empty-state";
import { copy } from "@/content/copy";
import { routes } from "@/lib/routes";

const t = copy.states;

export default function NotFound() {
  return (
    <EmptyState title={t.notFoundTitle}>
      <p>{t.notFoundBody}</p>
      <Link href={routes.activity} className="mt-3 inline-flex text-link hover:underline">
        {t.notFoundAction}
      </Link>
    </EmptyState>
  );
}
