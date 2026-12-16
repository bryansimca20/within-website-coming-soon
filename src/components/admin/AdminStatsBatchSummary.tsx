import { type ILedgerBox, type IScopeStats, PAY_BUCKET_WITHIN_HOUR, type PayBucket } from "@/app/utils/sample-stats";
import { formatMinutes } from "@/components/sample/utils/jakarta-date";
import type { SampleBatch } from "@/db/schema";

import { AdminStatsBars } from "./AdminStatsBars";
import { AdminStatsCard, AdminStatsEmpty } from "./AdminStatsCard";
import { AdminStatsColumns } from "./AdminStatsColumns";
import { AdminStatsLedger } from "./AdminStatsLedger";
import { countOf, percentOf, shareOf } from "./utils/stats-format";

/** A no-break space keeps each unit on its number's line in the narrow columns. */
const BUCKET_LABEL: Record<PayBucket, string> = {
  under_5: "Under 5 min",
  from_5_to_15: "5 to 15 min",
  from_15_to_30: "15 to 30 min",
  from_30_to_60: "30 to 60 min",
  from_1_to_6_h: "1 to 6 h",
  from_6_to_24_h: "6 to 24 h",
  over_24_h: "Over 24 h",
};

interface AdminStatsBatchSummaryProps {
  batch: SampleBatch;
  boxes: ILedgerBox[];
  stats: IScopeStats;
}

/** The top of one batch: its boxes, the steps from form to check-in, and how fast people paid. */
export function AdminStatsBatchSummary({ batch, boxes, stats }: AdminStatsBatchSummaryProps) {
  const { funnel, timeToPay } = stats;
  const steps = [["Sent the form", funnel.people], ["Paid", funnel.paid], ["Shipped", funnel.shipped], ["Delivered", funnel.delivered], ["Checked in", funnel.checkedIn]] as const;
  const tallest = Math.max(1, ...timeToPay.buckets.map((bucket) => bucket.count));
  const facts = [
    { value: String(funnel.holdingNow), label: "holding now" },
    { value: String(funnel.didNotPay), label: "did not pay" },
    { value: timeToPay.medianMinutes === null ? "Not yet" : formatMinutes(Math.round(timeToPay.medianMinutes)), label: "median time to pay" },
  ];

  return (
    <>
      <AdminStatsCard title="Boxes">
        <div className="flex flex-wrap items-end gap-x-12 gap-y-4">
          <p className="m-0 flex items-baseline gap-2.5">
            <span className="text-display-md leading-none font-medium tracking-[-0.03em] text-wi-black tabular-nums">{funnel.paid}</span>
            <span className="text-body text-wi-ink-500">of {batch.capacity} boxes paid</span>
          </p>
          <dl className="m-0 flex flex-wrap gap-x-8 gap-y-3">
            {facts.map((fact) => (
              <div key={fact.label} className="flex flex-col-reverse gap-0.5">
                <dt className="text-sm text-wi-ink-500">{fact.label}</dt>
                <dd className="m-0 text-h3 font-medium tabular-nums text-wi-black">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <AdminStatsLedger batchId={batch.id} boxes={boxes} />
      </AdminStatsCard>
      <div className="grid gap-6 md:grid-cols-2">
        <AdminStatsCard title="From request to check-in" note={`Share of the ${countOf(funnel.people, "person", "people")} who sent the form.`}>
          {funnel.people === 0 ? <AdminStatsEmpty>No forms yet.</AdminStatsEmpty> : (
            <>
              <AdminStatsBars rows={steps.map(([label, count]) => ({ label, primary: String(count), secondary: percentOf(count, funnel.people), fills: [{ share: shareOf(count, funnel.people), tone: "ink" }] }))} />
              <p className="m-0 text-xs text-wi-ink-500">{`${funnel.didNotPay} did not pay before their hold ended. ${countOf(funnel.holdingNow, "box is", "boxes are")} held now.${funnel.cancelled === 0 ? "" : ` ${funnel.cancelled} cancelled.`}`}</p>
            </>
          )}
        </AdminStatsCard>
        <AdminStatsCard title="Time to pay" note={`From sending the form to a paid order, for the ${timeToPay.paid} who paid.${timeToPay.hasBankTransfer ? " A bank transfer counts until a founder confirmed it." : ""}`}>
          {timeToPay.paid === 0 ? <AdminStatsEmpty>Nobody has paid yet.</AdminStatsEmpty> : (
            <>
              <AdminStatsColumns columns={timeToPay.buckets.map((bucket) => ({ label: BUCKET_LABEL[bucket.key], value: String(bucket.count), share: bucket.count / tallest, tone: PAY_BUCKET_WITHIN_HOUR.has(bucket.key) ? "ink" : "soft" }))} />
              <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1.5 p-0 text-xs text-wi-ink-500">
                <li className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-[3px] bg-wi-black" />Paid within 1 hour: {timeToPay.withinHour} of {timeToPay.paid}</li>
                <li className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-[3px] bg-wi-ink-300" />Paid after 1 hour: {timeToPay.paid - timeToPay.withinHour}</li>
              </ul>
            </>
          )}
        </AdminStatsCard>
      </div>
    </>
  );
}
