import { copy } from "@/content/copy";
import { z } from "zod";
import { parseSiweMessage } from "viem/siwe";
import { publicClient } from "@/server/chain";
import { json, problem } from "@/server/http";
import { session } from "@/server/session";

const body = z.object({ message: z.string().max(2_000), signature: z.string().startsWith("0x") });

/** Sign-In with Ethereum. Any wallet may sign in; what it can then do is limited to its own family. */
export async function POST(req: Request) {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return problem(400, copy.api.signInShape);
  const s = await session();
  if (!s.nonce) return problem(400, copy.api.nonceFirst);
  const fields = parseSiweMessage(parsed.data.message);
  const host = req.headers.get("host") ?? "";
  const valid = await publicClient().verifySiweMessage({
    message: parsed.data.message,
    signature: parsed.data.signature as `0x${string}`,
    nonce: s.nonce,
    domain: host,
  });
  s.nonce = undefined;
  if (!valid || !fields.address) {
    await s.save();
    return problem(401, copy.api.badSignature);
  }
  s.address = fields.address;
  s.issuedAt = Date.now();
  await s.save();
  return json({ address: s.address });
}
