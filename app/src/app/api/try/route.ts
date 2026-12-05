import { copy } from "@/content/copy";
import { z } from "zod";
import { instructionChars } from "@/lib/settings";
import { clientIpHash, json, problem } from "@/server/http";
import { advance, createPayment } from "@/server/pipeline";
import { allowPublicTry } from "@/server/ratelimit";

export const maxDuration = 60;

const body = z.object({ text: z.string().trim().min(instructionChars.min).max(instructionChars.publicMax) });

/** Public: anyone may try to get a payment past the Bouncer. Never auto-approved. */
export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return problem(400, copy.api.instructionLength(instructionChars.publicMax));
  }
  const ipHash = clientIpHash(req);
  const allowed = await allowPublicTry(ipHash);
  if (!allowed.ok) return problem(429, allowed.reason);
  const row = await createPayment({ source: "public", rawInput: parsed.data.text, ipHash });
  // Run the first step (the AI read) now so the visitor sees progress immediately; polling does the rest.
  await advance(row.id);
  return json({ id: row.id }, 201);
}
