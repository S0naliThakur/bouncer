import Link from "next/link";
import type { Address } from "viem";
import { copy } from "@/content/copy";
import { routes } from "@/lib/routes";
import { AddressLink } from "../payment/explorer-links";

/** Says whose account a page shows: the visitor's own once signed in, else the public demo family's. */
export function ScopeLine({ scope, account }: { scope: "visitor" | "demoGuardian" | "own"; account: Address }) {
  const t = copy.scope;
  return (
    <p className="text-label text-ink-2">
      {scope === "own" ? (
        <>
          {t.mine} <AddressLink address={account} />.
        </>
      ) : scope === "demoGuardian" ? (
        t.demoGuardian
      ) : (
        <>
          {t.demo}{" "}
          <Link href={routes.desk} className="text-link hover:underline">
            {t.setUp}
          </Link>
        </>
      )}
    </p>
  );
}
