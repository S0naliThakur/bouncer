import type { ReactNode } from "react";
import { AddressLink } from "@/components/payment/explorer-links";
import { Check as CheckStatus } from "@/components/ui/badge";
import { Check, Cross } from "@/components/ui/icons";
import { PageHeader, Section } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { Cell, DataTable, Row, type Column } from "@/components/ui/table";
import { copy } from "@/content/copy";
import { agentProfile } from "@/server/agent-profile";

export const dynamic = "force-dynamic";

const t = copy.agent;
const AGENT_ROLE = "AP_AGENT";

const columns: Column[] = [
  { key: "claim", label: t.columns.claim, width: "w-1/2" },
  { key: "check", label: t.columns.check },
];

function Claim({ claim, proof, ok }: { claim: string; proof: ReactNode; ok: boolean }) {
  return (
    <Row>
      <Cell className="align-top">{claim}</Cell>
      <Cell>
        <CheckStatus ok={ok} icon={ok ? <Check /> : <Cross />}>
          {ok ? t.holds : t.fails}
        </CheckStatus>
        <div className="mt-1 text-caption text-ink-2">{proof}</div>
      </Cell>
    </Row>
  );
}

export default async function Agent() {
  const a = await agentProfile();
  const owned = a.ownedAccounts[0];
  return (
    <>
      <PageHeader eyebrow={t.eyebrow} title={a.name} description={t.description} monoTitle />

      <DataTable columns={columns}>
        <Claim
          claim={t.claims.operator}
          ok={Boolean(owned?.verified)}
          proof={
            owned ? (
              <>
                {t.proofs.ownedAccount} <AddressLink address={owned.address} />
                {owned.expiresAt ? t.proofs.signedUntil(owned.expiresAt.slice(0, 10)) : t.proofs.signedConsent}
                {owned.problem && t.proofs.problem(owned.problem)}
              </>
            ) : (
              t.proofs.noOwnedAccount
            )
          }
        />
        <Claim
          claim={t.claims.requestOnly}
          ok={a.enforced.roles.length === 1 && a.enforced.roles[0] === AGENT_ROLE}
          proof={t.proofs.roles(a.enforced.roles.join(", "))}
        />
        <Claim claim={t.claims.soleHolder} ok={a.enforced.roleIsSoleHolder} proof={t.proofs.soleHolder} />
        <Claim
          claim={t.claims.guestsOnly}
          ok={a.enforced.allowlistSize > 0}
          proof={
            <>
              {t.proofs.treasury} <AddressLink address={a.enforced.treasury} /> {t.proofs.guestsOnly(a.enforced.allowlistSize)}
            </>
          }
        />
      </DataTable>

      {(a.context || a.webEndpoint) && (
        <Section title={t.contextTitle}>
          {a.context && (
            <Panel as="pre" padded className="font-mono text-caption whitespace-pre-wrap text-ink-2">
              {a.context}
            </Panel>
          )}
          {a.webEndpoint && (
            <p className="text-caption text-ink-3">
              {t.webEndpoint} {a.webEndpoint}
            </p>
          )}
        </Section>
      )}
    </>
  );
}
