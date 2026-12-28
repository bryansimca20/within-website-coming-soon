import { AdminWaitlistDates } from "@/components/admin/AdminWaitlistDates";
import { db } from "@/db/client";
import { requireAdmin } from "@/lib/admin-session";
import { WaitlistSettingsService } from "@/services/waitlist-settings.service";

export const dynamic = "force-dynamic";

/** The waitlist's settings: when it stops taking signups, and when early access opens. */
export default async function AdminWaitlistPage() {
  await requireAdmin();
  const dates = await WaitlistSettingsService.dates(db);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 md:px-10 md:py-10">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-h1 font-medium tracking-[-0.02em] text-wi-black">Waitlist</h1>
        <p className="m-0 text-sm text-wi-ink-500">First the waitlist closes. Then early access opens for everyone on it.</p>
      </div>
      <AdminWaitlistDates dates={dates} now={new Date()} />
    </main>
  );
}
