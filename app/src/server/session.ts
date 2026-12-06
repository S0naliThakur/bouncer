import "server-only";
import { getIronSession, type SessionOptions } from "iron-session";
import { cookies } from "next/headers";
import type { Address } from "viem";
import { env } from "./env";
import { demoFamily, viewingOf, type Family, type OwnFamily, type Viewing } from "./family";
import { findFamily } from "./families";

/** Guardian session: Sign-In with Ethereum, in a sealed httpOnly cookie. Any wallet may sign in; it then acts only for its own family. */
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

/** The signed-in wallet, or null. */
export async function signedInAddress(): Promise<Address | null> {
  return (await session()).address ?? null;
}

/** The family the signed-in guardian acts for, once its setup is complete; null otherwise. */
export async function currentFamily(): Promise<Family | null> {
  const address = await signedInAddress();
  return address ? findFamily({ guardian: address }) : null;
}

/** Whose account a page shows, for the signed-in visitor (see `viewingOf`). */
export async function viewing(): Promise<Viewing> {
  return viewingOf(await currentFamily(), demoFamily());
}

/** The signed-in guardian's own self-serve family, the only one people can be added to; null otherwise. */
export async function ownFamily(): Promise<OwnFamily | null> {
  const v = await viewing();
  return v.kind === "own" ? v.family : null;
}
