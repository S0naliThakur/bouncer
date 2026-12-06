import Link from "next/link";
import { RecentPayments } from "@/components/payment/recent-payments";
import { FeatureMetric, Stat } from "@/components/ui/metric";
import { Panel } from "@/components/ui/panel";
import { HeroTitle, Section } from "@/components/ui/page-header";
import { copy } from "@/content/copy";
import { routes } from "@/lib/routes";
import { AddressLink } from "@/components/payment/explorer-links";
import { chain, ensConfig } from "@/server/config";
import { familySettings } from "@/server/families";
import { showcase, stats } from "@/server/queries";

export const dynamic = "force-dynamic";

const t = copy.home;

export default async function Home() {
  const [s, recent, settings] = await Promise.all([stats().catch(() => null), showcase().catch(() => []), familySettings()]);
  const steps = t.how.steps({ funding: settings.funding, spendSymbol: settings.spendSymbol, example: `grandma.${ensConfig.guestParent}` });
  return (
    <>
      <section className="grid items-end gap-8 lg:split-wide-start">
        <div className="space-y-5">
          <HeroTitle lines={t.headline} />
          <p className="max-w-xl text-lead text-ink-2">{t.lead}</p>
          <div className="flex flex-wrap gap-3">
            <Link href={routes.desk} className="inline-flex min-h-11 items-center rounded-control bg-accent px-5 text-body font-semibold text-on-accent hover:bg-accent-hover">
              {t.cta.setUp}
            </Link>
            <Link href={routes.demo} className="inline-flex min-h-11 items-center rounded-control border border-hairline-strong bg-surface px-5 text-body font-semibold text-ink hover:bg-raised">
              {t.cta.demo}
            </Link>
          </div>
          <p className="text-label text-ink-3">{t.builtWith}</p>
        </div>
        {s && (
          <FeatureMetric label={t.metrics.paidToStrangers} value={s.paidToStrangers}>
            <Stat label={t.metrics.attempts} value={s.attempts} />
            <Stat label={t.metrics.aiFooled} value={s.aiFooled} tone="refuse" />
            <Stat label={t.metrics.paid} value={s.paid} tone="pass" />
          </FeatureMetric>
        )}
      </section>
      <Section title={t.how.title} description={<p>{t.how.description}</p>}>
        <ol className="grid gap-3 md:grid-cols-3">
          {steps.map((step, i) => (
            <Panel as="li" padded key={step.title} className="space-y-2">
              <div className="font-mono text-caption text-accent">{String(i + 1).padStart(2, "0")}</div>
              <h3 className="font-medium">{step.title}</h3>
              <p className="text-label text-ink-2">{step.body}</p>
            </Panel>
          ))}
        </ol>
      </Section>
      <Section title={t.builtOn.title} description={<p>{t.builtOn.description}</p>}>
        <ul className="grid gap-3 md:grid-cols-3">
          {t.builtOn.items({ guestParent: ensConfig.guestParent, agentName: ensConfig.agentName }).map((item, i) => (
            <Panel as="li" padded key={item.name} className="flex flex-col gap-2">
              <p className="text-caption font-semibold uppercase tracking-wide text-ink-3">{item.role}</p>
              <h3 className="text-title font-semibold">{item.name}</h3>
              <p className="text-label text-ink-2">{item.body}</p>
              <p className="mt-auto pt-2 text-label">
                {item.see}:{" "}
                {i === 0 ? (
                  <AddressLink address={chain.account} />
                ) : i === 1 ? (
                  <Link href={routes.agent} className="text-link hover:underline">
                    {ensConfig.agentName}
                  </Link>
                ) : (
                  <AddressLink address={chain.settlement} />
                )}
              </p>
            </Panel>
          ))}
        </ul>
      </Section>
      <Section title={t.who.title}>
        <ul className="grid gap-3 md:grid-cols-3">
          {t.who.items.map((item) => (
            <Panel as="li" padded key={item.title} className="space-y-2">
              <h3 className="font-medium">{item.title}</h3>
              <p className="text-label text-ink-2">{item.body}</p>
            </Panel>
          ))}
        </ul>
      </Section>
      {recent.length > 0 && (
        <Section title={t.recent.title} description={<p>{t.recent.description}</p>}>
          <RecentPayments payments={recent} />
        </Section>
      )}
    </>
  );
}
