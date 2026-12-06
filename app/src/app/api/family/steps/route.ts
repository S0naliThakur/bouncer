import { z } from "zod";
import { isHex } from "viem";
import { reviveMetaTx } from "@/lib/approval-typed-data";
import { submitSetupStep } from "@/server/families";
import { json, problem } from "@/server/http";
import { signedInAddress } from "@/server/session";

export const maxDuration = 60;

const body = z.object({
  index: z.number().int().min(0),
  metaTx: z.unknown(),
  signature: z.string().refine((s) => isHex(s) && s.length === 132),
});

/** One setup step, signed by the guardian's wallet. Checked here, then by the account on-chain. */
export async function POST(req: Request) {
  const guardian = await signedInAddress();
  if (!guardian) return problem(401, "Sign in with your wallet first.");
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return problem(400, "That is not a signed setup step.");
  let mt;
  try {
    mt = reviveMetaTx(parsed.data.metaTx);
  } catch {
    return problem(400, "That is not a signed setup step.");
  }
  const r = await submitSetupStep(guardian, parsed.data.index, mt, parsed.data.signature as `0x${string}`);
  return r.ok ? json({ tx: r.tx, done: r.done }) : problem(r.status, r.reason);
}
