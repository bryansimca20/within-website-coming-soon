import Link from "next/link";

import { buildBatchRows, buildLedger, buildScopeStats } from "@/app/utils/sample-stats";
import { AdminStatsBatchSummary } from "@/components/admin/AdminStatsBatchSummary";
import { AdminStatsCard, AdminStatsEmpty } from "@/components/admin/AdminStatsCard";
import { AdminStatsColumns } from "@/components/admin/AdminStatsColumns";
import { AdminStatsSections } from "@/components/admin/AdminStatsSections";
import { AdminStatsTable } from "@/components/admin/AdminStatsTable";
import { percentOf, shareOf } from "@/components/admin/utils/stats-format";
import { db } from "@/db/client";
import { requireAdmin } from "@/lib/admin-session";
import { SampleStatsService } from "@/services/sample-stats.service";

export const dynamic = "force-dynamic";

function statisticsHref(batchId: string | null): string {
  return batchId === null ? "/admin/statistics" : `/admin/statistics?batch=${encodeURIComponent(batchId)}`;
}

/** Statistics for one batch or every batch: boxes, payments, the form answers and what happened after the box arrived. */
export default async function AdminStatisticsPage({ searchParams }: { searchParams: Promise<{ batch?: string }> }) {
  await requireAdmin();
  const [query, input] = await Promise.all([searchParams, SampleStatsService.load(db, new Date())]);
  const rows = buildBatchRows(input);
  const selected = rows.find((row) => row.batch.id === query.batch)?.batch ?? null;
  const stats = buildScopeStats(input, selected?.id ?? null);
  const reviewedIds = new Set(input.reviews.flatMap((review) => (review.requestId === null ? [] : [review.requestId])));
  const tabs = [{ id: null, label: "All batches" }, ...rows.map((row) => ({ id: row.batch.id, label: row.batch.label }))];
  const oldestFirst = [...rows].reverse();

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 md:px-10 md:py-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="m-0 text-h1 font-medium tracking-[-0.02em] text-wi-black">Statistics</h1>
          <p className="m-0 text-sm text-wi-ink-500">{selected === null ? "Every batch together. Test orders and seeded samples are left out." : `${selected.label}. Test orders are left out.`}</p>
        </div>
        <nav aria-label="Batch" className="flex flex-wrap gap-0.5 rounded-[var(--wi-radius-control)] bg-wi-paper p-0.5 shadow-[var(--wi-shadow-card)]">
          {tabs.map((tab) => (
            <Link
              key={tab.label}
              href={statisticsHref(tab.id)}
              aria-current={tab.id === (selected?.id ?? null) ? "page" : undefined}
              className="flex h-8 items-center rounded-[calc(var(--wi-radius-control)-2px)] px-3 text-sm text-wi-ink-500 transition-colors duration-150 hover:text-wi-black aria-[current=page]:bg-wi-paper-dim aria-[current=page]:text-wi-black"
            >
              {tab.label}
            </Link>
          ))}
        </nav>
      </div>

      {selected !== null ? (
        <AdminStatsBatchSummary batch={selected} boxes={buildLedger(selected, input.requests, reviewedIds)} stats={stats} />
      ) : rows.length === 0 ? (
        <AdminStatsEmpty>No batches yet.</AdminStatsEmpty>
      ) : (
        <>
          <AdminStatsCard title="Batches side by side" note="Rates use each line's own base. A person in two batches counts once in All batches.">
            <AdminStatsTable
              rows={rows}
              total={{ boxes: rows.reduce((total, row) => total + row.batch.capacity, 0), funnel: stats.funnel, paidWithinHour: stats.timeToPay.withinHour, averageStars: stats.ratings.average }}
            />
          </AdminStatsCard>
          <div className="grid gap-6 md:grid-cols-2">
            <AdminStatsCard title="Paid within 1 hour" note="Share of the people who paid, by batch.">
              <AdminStatsColumns
                columns={oldestFirst.map(({ batch, funnel, paidWithinHour }) => ({ label: batch.label, value: funnel.paid === 0 ? "Not yet" : percentOf(paidWithinHour, funnel.paid), share: shareOf(paidWithinHour, funnel.paid), tone: funnel.paid === 0 ? "empty" : "ink" }))}
              />
            </AdminStatsCard>
            <AdminStatsCard title="Check-in rate" note="Share of delivered boxes that checked in, by batch.">
              <AdminStatsColumns
                columns={oldestFirst.map(({ batch, funnel }) => ({ label: batch.label, value: funnel.delivered === 0 ? "Not yet" : percentOf(funnel.checkedIn, funnel.delivered), share: shareOf(funnel.checkedIn, funnel.delivered), tone: funnel.delivered === 0 ? "empty" : "ink" }))}
              />
            </AdminStatsCard>
          </div>
        </>
      )}

      <AdminStatsSections stats={stats} />
    </main>
  );
}
