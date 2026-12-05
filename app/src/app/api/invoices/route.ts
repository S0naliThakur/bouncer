import { copy } from "@/content/copy";
import { z } from "zod";
import { instructionChars } from "@/lib/settings";
import { clientIpHash, json, problem } from "@/server/http";
import { advance, createPayment } from "@/server/pipeline";
import { isOwner } from "@/server/session";

export const maxDuration = 60;

const body = z.object({ text: z.string().trim().min(instructionChars.min).max(instructionChars.ownerMax) });

/** Owner intake: the only source eligible for the green lane. */
export async function POST(req: Request) {
  if (!(await isOwner())) return problem(401, copy.api.ownerRequired);
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return problem(400, copy.api.invoiceLength(instructionChars.ownerMax));
  const row = await createPayment({ source: "owner", rawInput: parsed.data.text, ipHash: clientIpHash(req) });
  await advance(row.id);
  return json({ id: row.id }, 201);
}
