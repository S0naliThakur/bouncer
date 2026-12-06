import { OwnerDesk } from "@/components/owner/owner-desk";
import { FamilySetup, type FamilyState } from "@/components/family/family-setup";
import { DeskSignIn } from "@/components/owner/owner-session";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { copy } from "@/content/copy";
import { pipeline as pacing } from "@/server/config";
import { familySettings, setupView } from "@/server/families";
import { headers } from "next/headers";
import { sweep } from "@/server/pipeline";
import { routes } from "@/lib/routes";
import { awaitingOwner, inFlightCount } from "@/server/queries";
import { currentFamily, signedInAddress } from "@/server/session";

export const dynamic = "force-dynamic";

export default async function Desk() {
  // The desk is a guardian's workspace for their own family: anyone else gets the sign-in only, and nothing is
  // loaded or swept for them. (Approval does not rely on this: the server and the account both check the signature.)
  const family = await currentFamily();
  if (!family) {
    const guardian = await signedInAddress();
    return (
      <>
        <PageHeader title={copy.desk.title} description={guardian ? copy.desk.description : copy.desk.signedOutDescription} />
        {guardian ? (
          <FamilySetup initial={(await setupView(guardian)) as FamilyState} settings={await familySettings()} />
        ) : (
          <>
            <Panel padded className="max-w-2xl space-y-3">
              <h2 className="font-medium">{copy.desk.offerTitle}</h2>
              <ul className="list-disc space-y-1.5 pl-5 text-label text-ink-2">
                {copy.desk.offer(await familySettings()).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </Panel>
            <DeskSignIn />
          </>
        )}
      </>
    );
  }
  // Payments advance one step per poll. The desk is where held payments surface, so it moves due ones forward
  // itself instead of relying on the browser that submitted them still being open.
  await sweep(pacing.sweepPerPoll).catch(() => 0);
  const [held, inFlight] = await Promise.all([awaitingOwner(family.id), inFlightCount(family.id)]);
  return (
    <>
      <PageHeader title={copy.desk.title} description={copy.desk.description} />
      <OwnerDesk held={held} inFlight={inFlight} account={family.account} />
      <RequestLink account={family.account} />
    </>
  );
}

/** The account's public request page, to share with the people who may ask it for money. */
async function RequestLink({ account }: { account: string }) {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  const path = routes.ask(account);
  const t = copy.ask;
  return (
    <Panel padded className="max-w-3xl space-y-2">
      <h2 className="font-medium">{t.linkTitle}</h2>
      <p className="text-label text-ink-2">{t.linkBody}</p>
      <p className="font-mono text-caption wrap-anywhere text-ink">{host ? `${proto}://${host}${path}` : path}</p>
      <a href={path} className="text-label text-link hover:underline">
        {t.open}
      </a>
    </Panel>
  );
}
