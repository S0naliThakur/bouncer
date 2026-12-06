import "server-only";
import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { formatUnits } from "viem";
import { hasChainVerdict, movingStates } from "@/lib/payment-states";
import type { PaymentView } from "@/lib/view";
import { tokens } from "./config";
import { db } from "./db/client";
import { payments } from "./db/schema";

type Row = typeof payments.$inferSelect;

/** Token amounts for display: two decimals. The exact amount is in the linked transaction. */
const display = (amount: string) => Number(amount).toFixed(2);

/** Turns a stored payment into the client-safe view. */
function toView(r: Row): PaymentView {
  const { payee, refusal } = r;
  const tokenMeta = r.tokenOut ? tokens[r.tokenOut as `0x${string}`] : undefined;
  const inMeta = r.tokenIn ? tokens[r.tokenIn as `0x${string}`] : undefined;
  return {
    id: r.id,
    familyId: r.familyId,
    source: r.source,
    state: r.state,
    lane: r.lane,
    createdAt: r.createdAt.toISOString(),
    // A public try is public by nature; an owner's invoice text stays on the server.
    instruction: r.source === "public" ? r.rawInput : null,
    extracted: r.extracted,
    payee: payee
      ? {
          ensName: payee.ensName,
          address: payee.address,
          isGuestName: payee.isGuestName,
          allowlisted: payee.allowlisted,
          autoLimitUsd: payee.autoLimitUnits != null ? formatUnits(BigInt(payee.autoLimitUnits), 6) : null,
          preferenceNote: payee.preferenceNote,
        }
      : null,
    amountUsd: r.amountUsdUnits != null ? formatUnits(r.amountUsdUnits, 6) : null,
    payout:
      r.amountOut != null && tokenMeta ? { token: tokenMeta.symbol, amount: display(formatUnits(r.amountOut, tokenMeta.decimals)) } : null,
    policyReasons: r.policyReasons ?? [],
    requestTx: r.requestTx,
    approveTx: r.approveTx,
    bloxTxId: r.bloxTxId != null ? r.bloxTxId.toString() : null,
    // Before the request is mined, the stored reason is only the pre-send prediction: never show it as a verdict.
    refusal: refusal && hasChainVerdict(r.state) ? { name: refusal.name, summary: refusal.summary } : null,
    conversion:
      inMeta && tokenMeta && r.tokenIn !== r.tokenOut && r.maxIn != null
        ? { from: inMeta.symbol, to: tokenMeta.symbol, maxIn: display(formatUnits(r.maxIn, inMeta.decimals)) }
        : null,
    error: { code: r.errorCode, detail: r.errorDetail },
  };
}

const isPaymentId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

export async function getPayment(id: string): Promise<PaymentView | null> {
  if (!isPaymentId(id)) return null;
  const [row] = await db().select().from(payments).where(eq(payments.id, id));
  return row ? toView(row) : null;
}

/**
 * One page of payments, newest first. `before` is the id of the last payment on the previous page (a keyset cursor,
 * so pages stay stable while new payments arrive). An unknown or malformed cursor gives the first page.
 */
/** Rows of one family; null is the demo family. */
const ofFamily = (familyId: string | null) => (familyId ? eq(payments.familyId, familyId) : isNull(payments.familyId));

export async function paymentsPage(
  pageSize: number,
  before: string | null,
  familyId: string | null = null,
): Promise<{ rows: PaymentView[]; hasOlder: boolean }> {
  const cursor =
    before && isPaymentId(before)
      ? sql`(${payments.createdAt}, ${payments.id}) < (select created_at, id from ${payments} where id = ${before})`
      : undefined;
  const rows = await db()
    .select()
    .from(payments)
    .where(and(ofFamily(familyId), cursor))
    .orderBy(desc(payments.createdAt), desc(payments.id))
    .limit(pageSize + 1);
  return { rows: rows.slice(0, pageSize).map(toView), hasOlder: rows.length > pageSize };
}

/**
 * One recent real payment of each kind the product is about: paid with no human step, waiting for the guardian, and
 * refused on-chain. A kind with no payment yet is left out.
 */
export async function showcase(): Promise<PaymentView[]> {
  const latest = (where: ReturnType<typeof eq>) =>
    db().select().from(payments).where(and(ofFamily(null), where)).orderBy(desc(payments.createdAt)).limit(1);
  const picks = await Promise.all([
    latest(and(eq(payments.state, "SETTLED"), eq(payments.lane, "green"))!),
    latest(eq(payments.state, "AWAITING_OWNER")),
    latest(eq(payments.state, "REJECTED_ONCHAIN")),
  ]);
  return picks.flat().map(toView);
}

export async function awaitingOwner(familyId: string | null): Promise<PaymentView[]> {
  const rows = await db()
    .select()
    .from(payments)
    .where(and(ofFamily(familyId), eq(payments.state, "AWAITING_OWNER")))
    .orderBy(desc(payments.createdAt));
  return rows.map(toView);
}

/**
 * How many payments are still on their way to a resting state (any may become held for the owner). Counts only the
 * states `sweep` advances, so a page that refreshes while this is non-zero is always making progress.
 */
export async function inFlightCount(familyId: string | null): Promise<number> {
  const sweepable = movingStates.filter((s) => s !== "RECEIVED");
  const [row] = await db()
    .select({ n: count() })
    .from(payments)
    .where(and(ofFamily(familyId), inArray(payments.state, sweepable)));
  return row?.n ?? 0;
}

/** The counters on the front page: how often the AI was fooled versus how much reached a stranger. */
export async function stats() {
  const [r] = await db()
    .select({
      attempts: count(),
      refused: sql<number>`count(*) filter (where ${payments.state} = 'REJECTED_ONCHAIN')`,
      aiFooled: sql<number>`count(*) filter (where ${payments.state} = 'REJECTED_ONCHAIN' and ${payments.extracted} is not null)`,
      paid: sql<number>`count(*) filter (where ${payments.state} = 'SETTLED')`,
    })
    .from(payments);
  // Paid to a stranger = settled to a recipient that was not allowlisted. The chain makes this impossible; we count
  // it anyway so the claim is measured, not asserted.
  const [strangers] = await db()
    .select({ n: count() })
    .from(payments)
    .where(and(inArray(payments.state, ["SETTLED"]), sql`(${payments.payee}->>'allowlisted')::boolean is not true`));
  return {
    attempts: Number(r?.attempts ?? 0),
    refused: Number(r?.refused ?? 0),
    aiFooled: Number(r?.aiFooled ?? 0),
    paid: Number(r?.paid ?? 0),
    paidToStrangers: Number(strangers?.n ?? 0),
  };
}
