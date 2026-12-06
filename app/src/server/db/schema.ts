import { bigint, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { JsonSafe } from "@/lib/json";
import { paymentStates } from "@/lib/payment-states";
import type { Payee } from "../directory";
import type { Extraction } from "../extractor";
import type { DecodedRevert } from "../treasury";

/** Stored JSON columns. Values go in through `toJsonSafe`, so bigints read back as decimal strings. */
export type StoredPayee = JsonSafe<Payee>;
export type StoredRefusal = JsonSafe<DecodedRevert>;

/**
 * Payments and their lifecycle (states in lib/payment-states). Each pipeline step moves a row forward by at most one
 * action and records the transition in payment_events in the same transaction.
 */

/**
 * Self-serve families. The guardian's wallet owns the account; the row only tracks how far setup has got, so a
 * guardian who closes the tab can resume. Members are not stored: the guest list is read from ENS and the chain.
 */
export const families = pgTable("families", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Checksummed guardian address; one family per guardian. */
  guardian: text("guardian").notNull().unique(),
  recovery: text("recovery").notNull(),
  account: text("account"),
  settlement: text("settlement"),
  deployTxs: jsonb("deploy_txs").$type<string[]>(),
  /** Index of the next FamilySetup step to sign; SETUP_STEPS when the account is configured. */
  setupStep: integer("setup_step").notNull().default(0),
  setupTxs: jsonb("setup_txs").$type<string[]>().notNull().default([]),
  fundTx: text("fund_tx"),
  ipHash: text("ip_hash"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Null for the demo family. */
    familyId: uuid("family_id").references(() => families.id),
    source: text("source", { enum: ["owner", "public"] }).notNull(),
    rawInput: text("raw_input").notNull(),
    state: text("state", { enum: paymentStates }).notNull().default("RECEIVED"),
    lane: text("lane", { enum: ["green", "amber"] }),
    // What the AI believed.
    extracted: jsonb("extracted").$type<Extraction>(),
    // Who it really is.
    payeeRef: text("payee_ref"),
    payeeName: text("payee_name"),
    payeeAddress: text("payee_address"),
    payee: jsonb("payee").$type<StoredPayee>(),
    // Money (6-decimal units, stored as bigint).
    amountUsdUnits: bigint("amount_usd_units", { mode: "bigint" }),
    tokenIn: text("token_in"),
    tokenOut: text("token_out"),
    amountOut: bigint("amount_out", { mode: "bigint" }),
    maxIn: bigint("max_in", { mode: "bigint" }),
    invoiceId: text("invoice_id"),
    policyReasons: jsonb("policy_reasons").$type<string[]>(),
    // What the chain did.
    requestTx: text("request_tx"),
    bloxTxId: bigint("blox_tx_id", { mode: "bigint" }),
    approveTx: text("approve_tx"),
    refusal: jsonb("refusal").$type<StoredRefusal>(),
    errorCode: text("error_code"),
    errorDetail: text("error_detail"),
    // Retry bookkeeping.
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    ipHash: text("ip_hash"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("payments_state_due_idx").on(t.state, t.nextAttemptAt),
    index("payments_created_idx").on(t.createdAt),
    index("payments_family_created_idx").on(t.familyId, t.createdAt),
  ],
);

export const paymentEvents = pgTable(
  "payment_events",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "cascade" }),
    fromState: text("from_state"),
    toState: text("to_state").notNull(),
    detail: jsonb("detail").$type<Record<string, unknown>>(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("payment_events_payment_idx").on(t.paymentId, t.id)],
);

export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);
