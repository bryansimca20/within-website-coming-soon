import { db } from "@/db/client";
import { sampleBatches } from "@/db/schema";
import { EarlyAccessService } from "@/services/early-access.service";
import { dispatchPaidEmail } from "@/services/sample-email-dispatch.service";
import { SampleFeedbackService } from "@/services/sample-feedback.service";
import { SampleNotifier } from "@/services/sample-notifier.service";
import { SampleRequestService } from "@/services/sample-request.service";
import { ShopifyCustomerService } from "@/services/shopify-customer.service";

export const dynamic = "force-dynamic";

/**
 * Daily (vercel.json): emails the check-in reminder to samplers delivered 7+ days ago with no check-in,
 * and retries any paid email that failed. Also tells Shopify about waitlist unsubscribes it missed.
 * Vercel Cron sends `Authorization: Bearer $CRON_SECRET`; anything else is refused.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret === undefined || secret === "" || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const due = await SampleFeedbackService.dueReminders(db, now);
  const batches = new Map((await db.select().from(sampleBatches)).map((batch) => [batch.id, batch]));
  for (const sampleRequest of await SampleRequestService.duePaidEmails(db)) {
    const batch = sampleRequest.batchId === null ? undefined : batches.get(sampleRequest.batchId);
    if (batch !== undefined) await dispatchPaidEmail(db, sampleRequest, batch, now);
  }
  let sent = 0;
  for (const sampleRequest of due) {
    const batch = sampleRequest.batchId === null ? null : batches.get(sampleRequest.batchId) ?? null;
    if (sampleRequest.batchId !== null && batch === null) continue;
    if (await SampleNotifier.sendFeedbackReminder(sampleRequest, batch)) {
      await SampleFeedbackService.markReminderSent(db, sampleRequest.id, now);
      sent += 1;
    }
  }

  const unsubscribed = await EarlyAccessService.retryUnsubscribes(db, ShopifyCustomerService.unsubscribe, now);

  return Response.json({ due: due.length, sent, unsubscribed });
}
