import { OwnerDesk } from "@/components/owner/owner-desk";
import { FamilySetup, type FamilyState } from "@/components/family/family-setup";
import { DeskSignIn } from "@/components/owner/owner-session";
import { PageHeader } from "@/components/ui/page-header";
import { copy } from "@/content/copy";
import { pipeline as pacing } from "@/server/config";
import { familySettings, setupView } from "@/server/families";
import { sweep } from "@/server/pipeline";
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
        <PageHeader title={copy.desk.title} description={copy.desk.description} />
        {guardian ? <FamilySetup initial={(await setupView(guardian)) as FamilyState} settings={await familySettings()} /> : <DeskSignIn />}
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
    </>
  );
}
