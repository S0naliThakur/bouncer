import { notFound } from "next/navigation";
import { isAddress, type Address } from "viem";
import { AddressLink } from "@/components/payment/explorer-links";
import { TryConsole } from "@/components/payment/try-console";
import { PageHeader } from "@/components/ui/page-header";
import { copy } from "@/content/copy";
import { findFamily } from "@/server/families";

export const dynamic = "force-dynamic";

const t = copy.ask;

/** An account's public request page: anyone with the link can ask its assistant for a payment. */
export default async function Ask({ params }: { params: Promise<{ account: string }> }) {
  const { account } = await params;
  if (!isAddress(account)) notFound();
  const family = await findFamily({ account: account as Address });
  if (!family) notFound();
  return (
    <>
      <PageHeader title={t.title} description={t.description} />
      <p className="text-label text-ink-2">
        {t.account} <AddressLink address={family.account} />
      </p>
      <TryConsole account={family.account} />
    </>
  );
}
