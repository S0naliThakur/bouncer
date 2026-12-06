import Link from "next/link";
import { TryConsole } from "@/components/payment/try-console";
import { PageHeader } from "@/components/ui/page-header";
import { copy } from "@/content/copy";
import { routes } from "@/lib/routes";

export const dynamic = "force-dynamic";

const t = copy.tryConsole;

/** The demo family's assistant, open to anyone: ready-made messages (honest and scam) or their own. */
export default function Demo() {
  return (
    <>
      <PageHeader
        title={t.title}
        description={
          <p>
            {t.intro}{" "}
            <Link href={routes.guests} className="whitespace-nowrap text-link hover:underline">
              {t.guestListLink}
            </Link>
          </p>
        }
      />
      <TryConsole />
    </>
  );
}
