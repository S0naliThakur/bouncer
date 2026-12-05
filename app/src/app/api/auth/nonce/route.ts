import { generateSiweNonce } from "viem/siwe";
import { json } from "@/server/http";
import { session } from "@/server/session";

export async function GET() {
  const s = await session();
  s.nonce = generateSiweNonce();
  await s.save();
  return json({ nonce: s.nonce });
}
