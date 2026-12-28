import { formatClosingLong } from "@/app/utils/waitlist-window";
import { AdminEarlyAccessAudience } from "@/components/admin/AdminEarlyAccessAudience";
import { AdminEarlyAccessDetails } from "@/components/admin/AdminEarlyAccessDetails";
import { AdminEarlyAccessSend } from "@/components/admin/AdminEarlyAccessSend";
import { AdminEarlyAccessTest } from "@/components/admin/AdminEarlyAccessTest";
import { formatJakarta } from "@/components/sample/utils/jakarta-date";
import { db } from "@/db/client";
import { requireAdmin } from "@/lib/admin-session";
import { isLiveSite } from "@/lib/site";
import { contentVersion, EarlyAccessService, selectMembers, sendBlocker, TEST_FIRST_NAME, TEST_UNSUBSCRIBE_TOKEN, testBlocker } from "@/services/early-access.service";
import { type PrelaunchListFailure, ShopifyCustomerService } from "@/services/shopify-customer.service";

export const dynamic = "force-dynamic";

/** One send step waits out Resend's rate limit, so the page's actions get more than the default time. */
export const maxDuration = 60;

const LIST_ERROR: Record<PrelaunchListFailure, string> = {
  setup: "This deployment has no Shopify keys, so the waitlist can't be read here. They are set per environment in Vercel.",
  credentials: "Shopify rejects this deployment's app keys. Compare them with the app in the Shopify Dev Dashboard, and check the app is still installed on the store.",
  access: "Shopify won't show this site the customer list. In the Shopify Dev Dashboard, give the app access to customers, names and emails included, release the version and update it on the store.",
  refused: "Shopify answered with an error, so the waitlist can't be read. The details are in the logs.",
  unavailable: "Shopify didn't answer, so the waitlist can't be counted. Reload the page in a minute.",
};

/** The early access email: its details, a test send, the send to the waitlist, and a preview of exactly what goes out. */
export default async function AdminEarlyAccessPage() {
  await requireAdmin();
  const now = new Date();
  const [settings, list] = await Promise.all([EarlyAccessService.settings(db), ShopifyCustomerService.listPrelaunchCustomers()]);
  const audience = list.ok ? selectMembers(list.customers, settings.includeSamplers) : null;
  const progress = await EarlyAccessService.progress(db, audience?.members ?? [], now);
  const preview = EarlyAccessService.render(settings, { firstName: TEST_FIRST_NAME, isSampler: false, token: TEST_UNSUBSCRIBE_TOKEN }, now);
  const blocker = !list.ok ? "The waitlist has to load first." : (sendBlocker(settings, now) ?? (isLiveSite() ? null : "This is a preview. The waitlist can only be emailed from the live site."));
  const version = contentVersion(settings);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 md:px-10 md:py-10">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-h1 font-medium tracking-[-0.02em] text-wi-black">Early access email</h1>
        <p className="m-0 text-sm text-wi-ink-500">Tells the waitlist how to get into the shop. Nothing goes out until you confirm it.</p>
      </div>

      {list.ok && audience !== null ? (
        <AdminEarlyAccessAudience progress={progress} leftOut={audience.leftOut} />
      ) : (
        <p role="alert" className="m-0 rounded-[var(--wi-radius-card)] bg-wi-paper p-5 text-sm font-medium text-wi-error shadow-[var(--wi-shadow-card)]">{list.ok ? null : `${LIST_ERROR[list.reason]}${list.code === null ? "" : ` (${list.code})`}`}</p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
          <AdminEarlyAccessDetails
            shopUrl={settings.shopUrl}
            shopPassword={settings.shopPassword ?? ""}
            opens={settings.opensAt === null ? null : formatClosingLong(settings.opensAt)}
            includeSamplers={settings.includeSamplers}
          />
          <AdminEarlyAccessTest lastTest={settings.testedAt === null || testBlocker(settings, now) !== null ? null : `This version was tested on ${formatJakarta(settings.testedAt)}, at ${settings.testedTo ?? "an unknown address"}.`} />
          <AdminEarlyAccessSend
            version={version}
            remaining={progress.remaining}
            sent={progress.sent}
            blocker={blocker}
            opensLater={settings.opensAt !== null && settings.opensAt > now ? formatClosingLong(settings.opensAt) : null}
          />
        </div>
        <section aria-labelledby="early-preview" className="flex min-w-0 flex-col gap-3 rounded-[var(--wi-radius-card)] bg-wi-paper p-5 shadow-[var(--wi-shadow-card)]">
          <div className="flex flex-col gap-1">
            <h2 id="early-preview" className="m-0 text-sm font-medium text-wi-black">Preview of the saved version</h2>
            <p className="m-0 text-xs leading-[18px] text-wi-ink-500">Subject: <span className="text-wi-black">{preview.subject}</span></p>
          </div>
          <iframe title="Early access email preview" srcDoc={preview.html} sandbox="" className="h-[920px] w-full rounded-[var(--wi-radius-control)] border border-wi-line" />
        </section>
      </div>
    </main>
  );
}
