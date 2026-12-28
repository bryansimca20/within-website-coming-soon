import { sql } from "drizzle-orm";

import { db } from "@/db/client";
import { toWaitlistWindow } from "@/app/utils/waitlist-window";
import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { AdminWaitlistDates } from "@/components/admin/AdminWaitlistDates";
import { MotionProvider } from "@/components/coming-soon/MotionProvider";
import { SamplePage } from "@/components/sample/SamplePage";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { WaitlistPage } from "@/components/waitlist/WaitlistPage";

export const dynamic = "force-dynamic";

const OPEN_UNTIL = new Date("2027-01-15T16:59:00Z");
const PASSED = new Date("2026-12-20T16:59:00Z");

/** Throwaway: renders each waitlist state with made-up data. Never merged. */
export default async function PreviewStates({ params, searchParams }: { params: Promise<{ state: string }>; searchParams: Promise<{ src?: string }> }) {
  const { state } = await params;
  const { src } = await searchParams;
  if (state === "frames") {
    return (
      <div className="flex w-max gap-4 bg-neutral-300 p-4">
        {(src ?? "").split(",").map((entry) => {
          const [name, size] = entry.split("@");
          const [width, height] = size.split("x").map(Number);
          return <iframe key={entry} src={`/preview-states/${name}`} width={width} height={height} className="shrink-0 bg-white" />;
        })}
      </div>
    );
  }
  if (state === "diag") {
    const migrations = await db.execute(sql`select id, created_at from drizzle.__drizzle_migrations order by created_at desc limit 5`);
    const columns = await db.execute(sql`select column_name from information_schema.columns where table_name = 'waitlist_settings'`);
    const rows = await db.execute(sql`select closes_at from waitlist_settings`);
    const tables = await db.execute(sql`select table_name from information_schema.tables where table_name like 'early_access%'`);
    return <pre>{JSON.stringify({ migrations, columns, rows, tables }, null, 1)}</pre>;
  }
  const now = new Date();
  const closesAt = state.includes("live") ? new Date(now.getTime() + 20_000) : state.includes("closed") ? PASSED : state.includes("none") ? null : OPEN_UNTIL;
  const opensAt = state.endsWith("opened") ? new Date("2026-12-22T03:00:00Z") : state.endsWith("both") ? new Date("2027-01-18T03:00:00Z") : null;
  const dates = { closesAt, opensAt };
  if (state.startsWith("admin")) {
    return (
      <div data-admin className="min-h-dvh bg-wi-paper-dim text-wi-ink-700">
        <TooltipProvider>
          <SidebarProvider>
            <AdminSidebar batches={[{ id: "b01", label: "Batch 01", phase: "open", detail: "", issues: 0 }]} issues={0} />
            <SidebarInset className="bg-wi-paper-dim">
              <header className="flex h-12 items-center border-b border-wi-line px-3 md:hidden"><SidebarTrigger /></header>
              <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 md:px-10 md:py-10">
                <div className="flex flex-col gap-1">
                  <h1 className="m-0 text-h1 font-medium tracking-[-0.02em] text-wi-black">Waitlist</h1>
                  <p className="m-0 text-sm text-wi-ink-500">First the waitlist closes. Then early access opens for everyone on it.</p>
                </div>
                <AdminWaitlistDates dates={dates} now={state.includes("near") ? new Date("2027-01-12T03:00:00Z") : now} />
              </main>
            </SidebarInset>
          </SidebarProvider>
        </TooltipProvider>
      </div>
    );
  }
  const waitlistWindow = toWaitlistWindow(dates, now);
  if (state.startsWith("sample")) {
    return <MotionProvider><SamplePage state={{ kind: state.startsWith("sample-full") ? "closed" : "upcoming", batch: { id: "b01", label: "Batch 01", capacity: 50, paymentMethod: "midtrans" } } as never} snapScriptUrl={null} waitlistWindow={waitlistWindow} /></MotionProvider>;
  }
  return <WaitlistPage isSampleBatchOpen={state.startsWith("batch")} waitlistWindow={waitlistWindow} />;
}
