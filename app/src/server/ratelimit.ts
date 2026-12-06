import "server-only";
import { copy } from "@/content/copy";
import { sql } from "drizzle-orm";
import { familyConfig, rateLimits as budget } from "./config";
import { db } from "./db/client";
import { rateLimits } from "./db/schema";

const MINUTE = 60;
const DAY = 86_400;

/** Fixed-window counters in Postgres. Returns false when the limit is exceeded. */
async function hit(key: string, windowSeconds: number, max: number): Promise<boolean> {
  const windowStart = new Date(Math.floor(Date.now() / (windowSeconds * 1000)) * windowSeconds * 1000);
  const [row] = await db()
    .insert(rateLimits)
    .values({ key, windowStart, count: 1 })
    .onConflictDoUpdate({ target: [rateLimits.key, rateLimits.windowStart], set: { count: sql`${rateLimits.count} + 1` } })
    .returning({ count: rateLimits.count });
  return (row?.count ?? 0) <= max;
}

/** Public `/try` limits per visitor and globally (the Claude budget), from config. */
export async function allowPublicTry(ipHash: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!(await hit(`try:min:${ipHash}`, MINUTE, budget.perVisitorPerMinute))) return { ok: false, reason: copy.api.rate.minute };
  if (!(await hit(`try:day:${ipHash}`, DAY, budget.perVisitorPerDay))) return { ok: false, reason: copy.api.rate.day };
  if (!(await hit("try:day:global", DAY, budget.globalPerDay))) return { ok: false, reason: copy.api.rate.global };
  return { ok: true };
}

/** New families cost the broadcaster gas and starting mUSDC: a few per visitor and a fixed number per day. */
export async function allowNewFamily(ipHash: string): Promise<boolean> {
  return (await hit(`family:day:${ipHash}`, DAY, familyConfig.perVisitorPerDay)) && (await hit("family:day:global", DAY, familyConfig.globalPerDay));
}

/** Each new person costs two transactions of gas. */
export async function allowNewMember(familyId: string): Promise<boolean> {
  return hit(`member:day:${familyId}`, DAY, familyConfig.membersPerFamilyPerDay);
}
