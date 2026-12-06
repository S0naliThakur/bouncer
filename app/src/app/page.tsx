import Link from "next/link";
import { RecentPayments } from "@/components/payment/recent-payments";
import { TryConsole } from "@/components/payment/try-console";
import { FeatureMetric, Stat } from "@/components/ui/metric";
import { HeroTitle, Section } from "@/components/ui/page-header";
import { copy } from "@/content/copy";
import { routes } from "@/lib/routes";
import { showcase, stats } from "@/server/queries";

export const dynamic = "force-dynamic";

const t = copy.home;

export default async function Home() {
  const [s, recent] = await Promise.all([stats().catch(() => null), showcase().catch(() => [])]);
  return (
    <>
      <section className="grid items-end gap-8 lg:split-wide-start">
        <div className="space-y-5">
          <HeroTitle lines={t.headline} />
          <p className="max-w-xl text-lead text-ink-2">{t.lead}</p>
          <p className="max-w-xl text-body text-ink-3">{t.alsoFor}</p>
        </div>
        {s && (
          <FeatureMetric label={t.metrics.paidToStrangers} value={s.paidToStrangers}>
            <Stat label={t.metrics.attempts} value={s.attempts} />
            <Stat label={t.metrics.aiFooled} value={s.aiFooled} tone="refuse" />
            <Stat label={t.metrics.paid} value={s.paid} tone="pass" />
          </FeatureMetric>
        )}
      </section>
      {recent.length > 0 && (
        <Section title={t.recent.title} description={<p>{t.recent.description}</p>}>
          <RecentPayments payments={recent} />
        </Section>
      )}
      <Section
        title={copy.tryConsole.title}
        description={
          <p>
            {copy.tryConsole.intro}{" "}
            <Link href={routes.guests} className="whitespace-nowrap text-link hover:underline">
              {copy.tryConsole.guestListLink}
            </Link>
          </p>
        }
      >
        <TryConsole />
      </Section>
    </>
  );
}
