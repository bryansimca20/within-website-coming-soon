import { notFound } from "next/navigation";

import { SampleStatusPage } from "@/components/sample/SampleStatusPage";
import { db } from "@/db/client";
import { MidtransService } from "@/services/midtrans.service";
import { dispatchPaidEmail } from "@/services/sample-email-dispatch.service";
import { SampleFeedbackService } from "@/services/sample-feedback.service";
import { SamplePaymentService } from "@/services/sample-payment.service";
import { SampleRequestService } from "@/services/sample-request.service";
import { SampleShipmentService } from "@/services/sample-shipment.service";

export const dynamic = "force-dynamic";

const TOKEN_PATTERN = /^[A-Za-z0-9]{24}$/;

/** How long the page waits for Xendit before it renders from our own rows. */
const SYNC_TIMEOUT_MS = 3_000;

/** The sampler's private status page, linked from every email. */
export default async function SampleStatusRoute({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!TOKEN_PATTERN.test(token)) notFound();

  const found = await SampleRequestService.findByToken(db, token);
  if (found === null) notFound();

  const now = new Date();
  const current = await SampleRequestService.markExpiredIfLapsed(db, found, now);
  const batch = await SampleRequestService.findBatch(db, current.batchId);
  // A sampler back from Xendit's page sees the payment before the webhook lands. A slow Xendit must not stall the page.
  const synced = await SamplePaymentService.syncPendingXendit(db, current, now, SYNC_TIMEOUT_MS);
  if (synced?.kind === "paid" && batch !== null) {
    await dispatchPaidEmail(db, synced.request, batch, now);
  }
  const request = synced?.kind === "paid" ? synced.request : current;
  const [payment, shipment, feedback] = await Promise.all([
    SamplePaymentService.latestForRequest(db, request.id),
    SampleShipmentService.latestForRequest(db, request.id),
    SampleFeedbackService.forRequest(db, request.id),
  ]);

  return (
    <SampleStatusPage
      request={request}
      boxWord={SampleRequestService.boxWord(request.boxNumber)}
      batchLabel={batch?.label ?? ""}
      minutesLeft={SampleRequestService.minutesLeft(request, now)}
      payment={payment}
      shipment={shipment}
      feedback={feedback}
      snapScriptUrl={request.paymentCode === null && payment?.provider !== "xendit" ? MidtransService.snapScriptUrl(MidtransService.environment()) : null}
    />
  );
}
