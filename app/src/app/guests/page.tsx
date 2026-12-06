import { AddPerson, AllowButton } from "@/components/family/add-person";
import { AddressLink } from "@/components/payment/explorer-links";
import { Check as CheckStatus } from "@/components/ui/badge";
import { Check, Cross } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/page-header";
import { ScopeLine } from "@/components/ui/scope-line";
import { Cell, DataTable, Row, type Column } from "@/components/ui/table";
import { copy } from "@/content/copy";
import { ensConfig } from "@/server/config";
import { guestTable } from "@/server/directory";
import { demoFamily } from "@/server/family";
import { familySettings } from "@/server/families";
import { currentFamily } from "@/server/session";

export const dynamic = "force-dynamic";

const t = copy.guests;

const columns: Column[] = [
  { key: "guest", label: t.columns.guest },
  { key: "address", label: t.columns.address, secondary: true },
  { key: "ens", label: t.columns.ens, secondary: true },
  { key: "allowlist", label: t.columns.allowlist },
  { key: "limit", label: t.columns.limit, align: "end" },
  { key: "paidIn", label: t.columns.paidIn, secondary: true },
];

function YesNo({ ok, yes, no }: { ok: boolean; yes: string; no: string }) {
  return (
    <CheckStatus ok={ok} icon={ok ? <Check /> : <Cross />}>
      {ok ? yes : no}
    </CheckStatus>
  );
}

export default async function Guests() {
  // A signed-in guardian sees their own family; everyone else sees the public demo family.
  const mine = await currentFamily();
  const family = mine ?? demoFamily();
  // Only self-serve families add people here; the demo family's names were set up once by its owner.
  const selfServe = mine?.id ? mine : null;
  const rows = await guestTable(family);
  const drift = rows.filter((r) => r.inEns !== r.allowlisted).length;
  return (
    <>
      <PageHeader title={t.title} description={t.description(ensConfig.guestParent)} />
      <ScopeLine scope={!mine ? "demo" : selfServe ? "mine" : "demoGuardian"} account={family.account} />
      <div className="space-y-3">
        <DataTable columns={columns} empty={selfServe ? t.emptyMine : t.empty}>
          {rows.map((r) => (
            <Row key={r.address}>
              <Cell className="font-medium">{r.name ?? <span className="text-ink-3">{t.noName}</span>}</Cell>
              <Cell secondary>
                <AddressLink address={r.address} />
              </Cell>
              <Cell secondary>
                <YesNo ok={r.inEns} yes={t.listed} no={t.missing} />
              </Cell>
              <Cell>
                {selfServe && r.inEns && !r.allowlisted ? (
                  <AllowButton account={selfServe.account} address={r.address} />
                ) : (
                  <YesNo ok={r.allowlisted} yes={t.allowed} no={t.notAllowed} />
                )}
              </Cell>
              <Cell align="end" numeric>
                {r.autoLimitUsd ? t.autoLimit(r.autoLimitUsd) : "—"}
              </Cell>
              <Cell muted secondary>
                {r.paidIn}
              </Cell>
            </Row>
          ))}
        </DataTable>
        <p className="text-caption text-ink-3">
          {drift === 0 ? t.inSync : t.drift(drift)} {t.treasury} <AddressLink address={family.account} /> · {t.sources}
        </p>
        {selfServe && <AddPerson account={selfServe.account} settings={await familySettings()} />}
      </div>
    </>
  );
}
