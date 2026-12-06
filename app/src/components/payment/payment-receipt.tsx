import { copy } from "@/content/copy";
import { displayTarget, formatTime, formatUsd, sentence } from "@/lib/format";
import { isMoving, outcomeOf, paidAutomatically, type PaymentView } from "@/lib/view";
import { Definition, DefinitionList } from "../ui/definition-list";
import { Receipt, ReceiptSection, ReceiptTotal } from "../ui/receipt";
import { Stamp } from "../ui/stamp";
import { AddressLink, TxLink } from "./explorer-links";
import { outcomeTone } from "./status";

const t = copy.paymentDetail;
const r = copy.receipt;

/** One payment as a printed receipt: what the AI read, the ENS check, what the treasury did, and what was paid. */
export function PaymentReceipt({ payment: p }: { payment: PaymentView }) {
  const outcome = outcomeOf(p);
  const paid = p.state === "SETTLED" && p.payout ? `${p.payout.amount} ${p.payout.token}` : r.nothingPaid;
  return (
    <Receipt
      title={r.title}
      meta={r.meta(p.id.slice(0, 8), formatTime(new Date(p.createdAt)))}
      total={<ReceiptTotal label={r.total} value={paid} />}
      footer={r.footer}
      stamp={
        outcome !== "working" && (
          <Stamp key={outcome} tone={outcomeTone(outcome)} size="lg" inked>
            {r.stamp[outcome]}
          </Stamp>
        )
      }
    >
      <ReceiptSection>
        <AiRead p={p} />
      </ReceiptSection>
      <ReceiptSection>
        <EnsCheck p={p} />
      </ReceiptSection>
      <ReceiptSection>
        <Treasury p={p} />
      </ReceiptSection>
      {p.state === "SETTLED" && p.conversion && (
        <ReceiptSection>
          <Conversion p={p} />
        </ReceiptSection>
      )}
    </Receipt>
  );
}

function AiRead({ p }: { p: PaymentView }) {
  const e = p.extracted;
  return (
    <DefinitionList title={t.columns.ai}>
      {!e ? (
        <Empty>{t.notRead}</Empty>
      ) : (
        <>
          <Definition term={t.payTo}>{e.payTo ? displayTarget(e.payTo) : "—"}</Definition>
          <Definition term={t.amount}>
            <span className="num">
              {e.amount} {e.currency}
            </span>
          </Definition>
          {e.invoiceRef && <Definition term={t.reference}>{e.invoiceRef}</Definition>}
          {e.flags.length > 0 && (
            <Definition term={t.warnings}>
              <span className="text-hold">{e.flags.map((f) => t.flags[f] ?? f).join(", ")}</span>
            </Definition>
          )}
        </>
      )}
    </DefinitionList>
  );
}

function EnsCheck({ p }: { p: PaymentView }) {
  const payee = p.payee;
  return (
    <DefinitionList title={t.columns.bouncer}>
      {!payee ? (
        <Empty>{p.error.detail ? sentence(p.error.detail) : t.notChecked}</Empty>
      ) : (
        <>
          <Definition term={t.ensName}>{payee.ensName ?? "—"}</Definition>
          <Definition term={t.resolvesTo}>
            <AddressLink address={payee.address} />
          </Definition>
          <Definition term={t.onGuestList}>
            <span className={payee.allowlisted ? "font-semibold text-pass" : "font-semibold text-refuse"}>{payee.allowlisted ? t.yes : t.no}</span>
          </Definition>
          {payee.allowlisted && <Definition term={t.paidIn}>{payee.preferenceNote}</Definition>}
          {payee.autoLimitUsd && <Definition term={t.autoLimit}>{formatUsd(payee.autoLimitUsd, 0)}</Definition>}
          {payee.allowlisted && p.lane === "amber" && p.policyReasons[0] && (
            <Definition term={t.needsOwnerBecause}>{p.policyReasons[0]}</Definition>
          )}
        </>
      )}
    </DefinitionList>
  );
}

function Treasury({ p }: { p: PaymentView }) {
  return (
    <DefinitionList title={t.columns.chain}>
      {!p.requestTx ? (
        <Empty>{p.state === "OVER_PUBLIC_LIMIT" ? t.notSentOverCap : isMoving(p.state) ? t.nothingSent : t.nothingWasSent}</Empty>
      ) : (
        <>
          <Definition term={t.request}>
            <TxLink hash={p.requestTx} />
          </Definition>
          {p.refusal && (
            <Definition term={t.refusal}>
              <span className="text-refuse">{p.refusal.name}</span>
            </Definition>
          )}
          {p.bloxTxId && <Definition term={t.bloxRequest}>#{p.bloxTxId}</Definition>}
          {p.approveTx && (
            <Definition term={t.approval}>
              <TxLink hash={p.approveTx} />
            </Definition>
          )}
          {p.state === "SETTLED" && (
            <Definition term={t.approvedBy}>{paidAutomatically(p) ? t.approvedAutomatically : t.approvedByGuardian}</Definition>
          )}
          {p.state === "SETTLED" && p.payout && (
            <Definition term={t.received}>
              {p.payout.amount} {p.payout.token}
            </Definition>
          )}
        </>
      )}
    </DefinitionList>
  );
}

/** The Uniswap leg of a settled payment: the swap ran inside the approval transaction, bounded by Settlement. */
function Conversion({ p }: { p: PaymentView }) {
  const c = p.conversion!;
  return (
    <DefinitionList title={t.conversionTitle}>
      <Definition term={t.converted}>{t.conversionPair(c.from, c.to)}</Definition>
      <Definition term={t.spentAtMost}>{t.spentAtMostValue(c.maxIn, c.from)}</Definition>
      {p.approveTx && (
        <Definition term={t.swapTx}>
          <TxLink hash={p.approveTx} />
        </Definition>
      )}
    </DefinitionList>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-ink-3">{children}</p>;
}
