import "server-only";
import { z } from "zod";
import { isAddress, isHex } from "viem";

/**
 * Environment for the deployed app, validated once at startup. A missing or malformed value throws here rather
 * than surfacing later as a confusing runtime error. Reads the owner's public ADDRESS only, never the OWNER or RECOVERY
 * private keys: the hosted app never holds the keys that govern the treasury (see SECURITY.md).
 */
const privateKey = z.string().refine((v) => isHex(v) && v.length === 66, "expected a 0x-prefixed 32-byte hex key");
const address = z.string().refine((v) => isAddress(v), "expected a checksummed or lowercase address");

const schema = z.object({
  AGENT_PRIVATE_KEY: privateKey,
  BROADCASTER_PRIVATE_KEY: privateKey,
  POLICY_PRIVATE_KEY: privateKey,
  OWNER_ADDRESS: address,
  SEPOLIA_RPC_URL: z.url(),
  SEPOLIA_RPC_URL_FALLBACK: z.url(),
  ANTHROPIC_API_KEY: z.string().startsWith("sk-ant-"),
  DATABASE_URL: z.url(),
  SESSION_SECRET: z.string().min(32),
  IP_HASH_SALT: z.string().min(32),
});

export type ServerEnv = z.infer<typeof schema>;

let cached: ServerEnv | undefined;

export function env(): ServerEnv {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    // Report which variables are wrong, never their values.
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid server environment: ${problems}`);
  }
  cached = parsed.data;
  return cached;
}
