import { z } from "zod";
import { getAddress, isAddress, isAddressEqual } from "viem";
import { toJsonSafe } from "@/lib/json";
import { memberInput } from "@/lib/settings";
import { ensConfig, tokens } from "@/server/config";
import { readRecords } from "@/server/directory";
import { addMember } from "@/server/families";
import { json, problem } from "@/server/http";
import { allowNewMember } from "@/server/ratelimit";
import { currentFamily } from "@/server/session";

export const maxDuration = 60;

const payable = new Set(Object.keys(tokens).map((a) => a.toLowerCase()));

const body = z.object({
  label: z.string().trim().toLowerCase().regex(memberInput.label),
  address: z.string().refine((s) => isAddress(s)),
  /** One of the tokens the account can pay out in (server/config `tokens`). */
  payoutToken: z.string().refine((s) => isAddress(s) && payable.has(s.toLowerCase())),
  autoLimitUsd: z.string().regex(memberInput.autoLimitUsd),
});

/**
 * Adds a person to the guardian's family: their ENS name with their records, on a resolver the guardian controls.
 * Returns the allowlist step for the guardian's wallet to sign; until it is signed, the account will not pay them.
 */
export async function POST(req: Request) {
  const family = await currentFamily();
  if (!family) return problem(401, "Sign in as a guardian whose family is set up.");
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return problem(400, "Check the name (lowercase letters, digits, hyphens), address and limit.");
  const m = parsed.data;
  if (isAddressEqual(m.address as `0x${string}`, family.account)) return problem(400, "That is the family account itself.");
  const name = `${m.label}.${ensConfig.guestParent}`;
  if ((await readRecords(name)).address) return problem(409, `${name} is already taken. Pick another name.`);
  if (family.id && !(await allowNewMember(family.id))) return problem(429, "Too many new people today. Try again tomorrow.");
  const r = await addMember(family, {
    label: m.label,
    address: getAddress(m.address),
    payoutToken: getAddress(m.payoutToken),
    autoLimitUsd: m.autoLimitUsd,
  });
  return json({ name: r.name, step: toJsonSafe(r.step) }, 201);
}
