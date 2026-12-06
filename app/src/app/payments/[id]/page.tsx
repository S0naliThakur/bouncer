import Link from "next/link";
import { notFound } from "next/navigation";
import { KeepMoving } from "@/components/payment/keep-moving";
import { PaymentDetail } from "@/components/payment/payment-detail";
import { copy } from "@/content/copy";
import { routes } from "@/lib/routes";
import { isMoving } from "@/lib/view";
import { getPayment } from "@/server/queries";

export const dynamic = "force-dynamic";

export default async function PaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await getPayment(id);
  if (!p) notFound();
  return (
    <div className="space-y-4">
      <Link href={routes.activity} className="inline-flex text-label text-ink-2 hover:text-ink">
        {copy.paymentDetail.back}
      </Link>
      <PaymentDetail payment={p} />
      <KeepMoving ids={isMoving(p.state) ? [p.id] : []} />
    </div>
  );
}
