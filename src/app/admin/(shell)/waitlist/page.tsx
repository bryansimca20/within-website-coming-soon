import { AdminWaitlistClosing } from "@/components/admin/AdminWaitlistClosing";
import { formatClosingLong, isWaitlistClosed, toJakartaInputValue } from "@/app/utils/waitlist-window";
import { db } from "@/db/client";
import { requireAdmin } from "@/lib/admin-session";
import { WaitlistSettingsService } from "@/services/waitlist-settings.service";

export const dynamic = "force-dynamic";

/** The waitlist's settings: the moment early access opens and the list stops taking signups. */
export default async function AdminWaitlistPage() {
  await requireAdmin();
  const closesAt = await WaitlistSettingsService.closesAt(db);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 md:px-10 md:py-10">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-h1 font-medium tracking-[-0.02em] text-wi-black">Waitlist</h1>
        <p className="m-0 text-sm text-wi-ink-500">When early access opens. The waitlist closes at the same moment.</p>
      </div>
      <AdminWaitlistClosing
        closingValue={closesAt === null ? null : toJakartaInputValue(closesAt)}
        closingLabel={closesAt === null ? null : formatClosingLong(closesAt)}
        isClosed={isWaitlistClosed(closesAt, new Date())}
      />
    </main>
  );
}
