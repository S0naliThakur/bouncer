import "server-only";
import { createHash } from "node:crypto";
import { env } from "./env";

/**
 * The client IP as Vercel reports it, hashed with a secret salt before storage. On Vercel, `x-real-ip` is set by the
 * platform; `x-forwarded-for`'s first entry is used as a fallback for local runs.
 */
export function clientIpHash(req: Request): string {
  const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  return createHash("sha256").update(`${env().IP_HASH_SALT}|${ip}`).digest("hex").slice(0, 32);
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body, (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v)), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

export function problem(status: number, reason: string): Response {
  return json({ error: reason }, status);
}
