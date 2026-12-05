import { copy } from "@/content/copy";
import { isMoving } from "@/lib/payment-states";
import { pipeline } from "@/server/config";
import { json, problem } from "@/server/http";
import { advance, sweep } from "@/server/pipeline";
import { getPayment } from "@/server/queries";

export const maxDuration = 60;

/** Status poll. Each poll advances this payment by at most one step, and nudges a few others. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const current = await getPayment(id);
  if (!current) return problem(404, copy.api.noSuchPayment);
  if (isMoving(current.state)) await advance(id);
  await sweep(pipeline.sweepPerPoll).catch(() => 0);
  return json(await getPayment(id));
}
