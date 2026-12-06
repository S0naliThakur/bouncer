import { copy } from "@/content/copy";
import { isAddress, type Address } from "viem";
import { z } from "zod";
import { instructionChars } from "@/lib/settings";
import { clientIpHash, json, problem } from "@/server/http";
import { findFamily } from "@/server/families";
import { advance, createPayment } from "@/server/pipeline";
import { allowPublicTry } from "@/server/ratelimit";

export const maxDuration = 60;

const body = z.object({
  text: z.string().trim().min(instructionChars.min).max(instructionChars.publicMax),
  /** The account the message is for: a family's request page. Absent = the demo family (the home page). */
  account: z.string().refine((a) => isAddress(a)).optional(),
});

/** Public: anyone may ask an account's assistant for a payment. Never auto-approved; it waits for that guardian. */
export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return problem(400, copy.api.instructionLength(instructionChars.publicMax));
  }
  const family = parsed.data.account ? await findFamily({ account: parsed.data.account as Address }) : null;
  if (parsed.data.account && !family) return problem(404, copy.ask.noSuchAccount);
  const ipHash = clientIpHash(req);
  const allowed = await allowPublicTry(ipHash);
  if (!allowed.ok) return problem(429, allowed.reason);
  const row = await createPayment({ source: "public", rawInput: parsed.data.text, ipHash, familyId: family?.id ?? null });
  // Run the first step (the AI read) now so the visitor sees progress immediately; polling does the rest.
  await advance(row.id);
  return json({ id: row.id }, 201);
}
