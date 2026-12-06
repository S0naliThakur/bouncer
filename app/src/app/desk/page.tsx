import { OwnerDesk } from "@/components/owner/owner-desk";
import { DeskSignIn } from "@/components/owner/owner-session";
import { PageHeader } from "@/components/ui/page-header";
import { copy } from "@/content/copy";
import { chain, pipeline as pacing } from "@/server/config";
import { sweep } from "@/server/pipeline";
import { awaitingOwner, inFlightCount } from "@/server/queries";
import { isOwner } from "@/server/session";

export const dynamic = "force-dynamic";

export default async function Desk() {
  // The desk is the owner's workspace: anyone else gets the sign-in only, and nothing is loaded or swept for them.
  // (Approval itself does not rely on this: the server and the treasury both check the owner's wallet signature.)
  if (!(await isOwner())) {
    return (
      <>
        <PageHeader title={copy.desk.title} description={copy.desk.description} />
        <DeskSignIn />
      </>
    );
  }
  // Payments advance one step per poll. The desk is where held payments surface, so it moves due ones forward
  // itself instead of relying on the browser that submitted them still being open.
  await sweep(pacing.sweepPerPoll).catch(() => 0);
  const [held, inFlight] = await Promise.all([awaitingOwner(), inFlightCount()]);
  return (
    <>
      <PageHeader title={copy.desk.title} description={copy.desk.description} />
      <OwnerDesk held={held} inFlight={inFlight} account={chain.account} />
    </>
  );
}
