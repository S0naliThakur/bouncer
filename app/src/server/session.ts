import "server-only";
import { getIronSession, type SessionOptions } from "iron-session";
import { cookies } from "next/headers";
import { isAddressEqual, type Address } from "viem";
import { env } from "./env";

/** Owner session: Sign-In with Ethereum, for OWNER_ADDRESS only, in a sealed httpOnly cookie. */
export type SessionData = { nonce?: string; address?: Address; issuedAt?: number };

const MAX_AGE_SECONDS = 8 * 60 * 60;

function options(): SessionOptions {
  return {
    cookieName: "bouncer_session",
    password: env().SESSION_SECRET,
    ttl: MAX_AGE_SECONDS,
    cookieOptions: { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/" },
  };
}

export async function session() {
  return getIronSession<SessionData>(await cookies(), options());
}

export async function isOwner(): Promise<boolean> {
  const s = await session();
  return Boolean(s.address && isAddressEqual(s.address, env().OWNER_ADDRESS as Address));
}
