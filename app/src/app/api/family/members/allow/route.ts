import { z } from "zod";
import { getAddress, isAddress, isHex } from "viem";
import { reviveMetaTx } from "@/lib/approval-typed-data";
import { toJsonSafe } from "@/lib/json";
import { prepareAllowStep, submitAllowStep } from "@/server/families";
import { json, problem } from "@/server/http";
import { currentFamily } from "@/server/session";

export const maxDuration = 60;

/** GET ?address=: the allowlist step for a person, for the guardian's wallet to sign. */
export async function GET(req: Request) {
  const family = await currentFamily();
  if (!family) return problem(401, "Sign in as a guardian whose family is set up.");
  const address = new URL(req.url).searchParams.get("address") ?? "";
  if (!isAddress(address)) return problem(400, "Not an address.");
  return json({ step: toJsonSafe(await prepareAllowStep(family, getAddress(address))) });
}

const body = z.object({
  address: z.string().refine((s) => isAddress(s)),
  metaTx: z.unknown(),
  signature: z.string().refine((s) => isHex(s) && s.length === 132),
});

/** POST: the guardian's signature adding the person to the account's allowlist. */
export async function POST(req: Request) {
  const family = await currentFamily();
  if (!family) return problem(401, "Sign in as a guardian whose family is set up.");
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return problem(400, "That is not a signed allowlist step.");
  let mt;
  try {
    mt = reviveMetaTx(parsed.data.metaTx);
  } catch {
    return problem(400, "That is not a signed allowlist step.");
  }
  const r = await submitAllowStep(family, getAddress(parsed.data.address), mt, parsed.data.signature as `0x${string}`);
  return r.ok ? json({ tx: r.tx }) : problem(r.status, r.reason);
}
