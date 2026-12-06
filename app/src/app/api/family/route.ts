import { z } from "zod";
import { isAddress } from "viem";
import { createFamily, setupView } from "@/server/families";
import { clientIpHash, json, problem } from "@/server/http";
import { allowNewFamily } from "@/server/ratelimit";
import { signedInAddress } from "@/server/session";

export const maxDuration = 60;

/** The signed-in guardian's family and, while setup is unfinished, the next step for their wallet to sign. */
export async function GET() {
  const guardian = await signedInAddress();
  if (!guardian) return problem(401, "Sign in with your wallet first.");
  return json(await setupView(guardian));
}

const body = z.object({ recovery: z.string().refine((s) => isAddress(s), "not an address") });

const reasons = {
  exists: "You already have a family. Reload to continue its setup.",
  "demo-owner": "This wallet runs the public demo family.",
  "same-recovery": "The backup address must be a different wallet from the one you signed in with.",
} as const;

/** Creates the guardian's family: deploys their account (owned by them) and its Settlement. */
export async function POST(req: Request) {
  const guardian = await signedInAddress();
  if (!guardian) return problem(401, "Sign in with your wallet first.");
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return problem(400, "Enter a backup wallet address (0x…).");
  const ipHash = clientIpHash(req);
  if (!(await allowNewFamily(ipHash))) return problem(429, "Too many new families today. Try again tomorrow.");
  const r = await createFamily(guardian, parsed.data.recovery as `0x${string}`, ipHash);
  if (!r.ok) return problem(409, reasons[r.reason]);
  return json({ account: r.family.account, settlement: r.family.settlement }, 201);
}
