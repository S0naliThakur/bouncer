import { copy } from "@/content/copy";
import { z } from "zod";
import { isAddressEqual, isHex } from "viem";
import { reviveMetaTx } from "@/lib/approval-typed-data";
import { toJsonSafe } from "@/lib/json";
import { json, problem } from "@/server/http";
import { db } from "@/server/db/client";
import { familyOfPayment } from "@/server/families";
import { approveByOwner } from "@/server/pipeline";
import { currentFamily } from "@/server/session";
import { getPayment } from "@/server/queries";
import { unsignedApproval } from "@/server/treasury";

export const maxDuration = 60;

/**
 * GET: the unsigned approval for a held payment, built from the mined request record. The wallet shows what it
 * signs (recipient, token, amount), and the account re-verifies everything on-chain, so the server is not trusted.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await getPayment(id);
  if (!p) return problem(404, copy.api.noSuchPayment);
  if (p.state !== "AWAITING_OWNER" || !p.bloxTxId) return problem(409, copy.api.notAwaiting);
  const family = await familyOfPayment(p.familyId, db());
  const me = await currentFamily();
  if (!me || !isAddressEqual(me.guardian, family.guardian)) return problem(403, copy.approval.notOwner);
  const mt = await unsignedApproval(BigInt(p.bloxTxId), family.guardian, family);
  return json({ metaTx: toJsonSafe(mt) });
}

const body = z.object({ metaTx: z.unknown(), signature: z.string().refine((s) => isHex(s) && s.length === 132) });

/** POST: the owner's wallet signature. Checked here (signer = owner, same request) and again on-chain. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return problem(400, copy.api.approvalShape);
  let mt;
  try {
    mt = reviveMetaTx(parsed.data.metaTx);
  } catch {
    return problem(400, copy.api.malformedApproval);
  }
  const result = await approveByOwner(id, mt, parsed.data.signature as `0x${string}`);
  return result.ok ? json({ tx: result.tx }) : problem(result.status, result.reason);
}
