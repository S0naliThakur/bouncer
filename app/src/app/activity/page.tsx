import Link from "next/link";
import { TxLink } from "@/components/payment/explorer-links";
import { KeepMoving } from "@/components/payment/keep-moving";
import { OutcomeBadge } from "@/components/payment/status";
import { MiniTrace, MiniTraceHeader } from "@/components/payment/trace";
import { PageHeader } from "@/components/ui/page-header";
import { ScopeLine } from "@/components/ui/scope-line";
import { Cell, DataTable, Row, RowLink, type Column } from "@/components/ui/table";
import { copy } from "@/content/copy";
import { formatTime, formatUsd } from "@/lib/format";
import { routes } from "@/lib/routes";
import { isMoving, outcomeOf, paidAutomatically } from "@/lib/view";
import { paymentsPage } from "@/server/queries";
import { demoFamily } from "@/server/family";
import { currentFamily } from "@/server/session";

export const dynamic = "force-dynamic";

const t = copy.activity;
const PAGE_SIZE = 25;

const columns: Column[] = [
  { key: "when", label: t.columns.when },
  { key: "source", label: t.columns.source, secondary: true },
  { key: "payTo", label: t.columns.payTo, secondary: true },
  { key: "checkpoints", label: <MiniTraceHeader />, secondary: true },
  { key: "outcome", label: t.columns.outcome },
  { key: "amount", label: t.columns.amount, align: "end", secondary: true },
  { key: "chain", label: t.columns.chain, secondary: true },
];

export default async function Activity({ searchParams }: { searchParams: Promise<{ before?: string | string[] }> }) {
  const { before } = await searchParams;
  const cursor = typeof before === "string" ? before : null;
  // A signed-in guardian sees their own family; everyone else sees the public demo family.
  const family = await currentFamily();
  const { rows, hasOlder } = await paymentsPage(PAGE_SIZE, cursor, family?.id ?? null);
  return (
    <>
      <PageHeader title={t.title} description={t.description} />
      <ScopeLine scope={!family ? "demo" : family.id ? "mine" : "demoGuardian"} account={(family ?? demoFamily()).account} />
      <DataTable
        columns={columns}
        empty={
          <>
            {t.empty}{" "}
            <Link href={family?.id ? routes.desk : routes.demo} className="text-link hover:underline">
              {family?.id ? t.emptyMineAction : t.emptyAction}
            </Link>
          </>
        }
      >
        {rows.map((p) => (
          <Row key={p.id} interactive>
            <Cell muted className="whitespace-nowrap">
              <RowLink href={routes.payment(p.id)}>{formatTime(new Date(p.createdAt))}</RowLink>
            </Cell>
            <Cell muted secondary>
              {t.source[p.source]}
            </Cell>
            <Cell secondary className="max-w-56 truncate font-mono text-caption">{p.extracted?.payTo ?? "—"}</Cell>
            <Cell secondary>
              <MiniTrace payment={p} />
            </Cell>
            <Cell>
              <OutcomeBadge outcome={outcomeOf(p)} automatic={paidAutomatically(p)} />
            </Cell>
            <Cell align="end" numeric secondary>
              {p.amountUsd ? formatUsd(p.amountUsd) : "—"}
            </Cell>
            <Cell secondary>{p.requestTx ? <TxLink hash={p.requestTx} /> : <span className="text-ink-3">—</span>}</Cell>
          </Row>
        ))}
      </DataTable>
      {(cursor || hasOlder) && (
        <nav aria-label={t.pagesLabel} className="flex justify-between text-label">
          {cursor ? (
            <Link href={routes.activity} className="text-link hover:underline">
              {t.newest}
            </Link>
          ) : (
            <span />
          )}
          {hasOlder && (
            <Link href={routes.activityBefore(rows.at(-1)!.id)} className="text-link hover:underline">
              {t.older}
            </Link>
          )}
        </nav>
      )}
      <KeepMoving ids={rows.filter((p) => isMoving(p.state)).map((p) => p.id)} />
    </>
  );
}
