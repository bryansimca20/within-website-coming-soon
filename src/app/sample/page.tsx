import type { Metadata } from "next";

import { toWaitlistWindow } from "@/app/utils/waitlist-window";
import { SamplePage } from "@/components/sample/SamplePage";
import { batchCopy } from "@/components/sample/utils/sample-copy";
import { db } from "@/db/client";
import { MidtransService } from "@/services/midtrans.service";
import { SampleRequestService } from "@/services/sample-request.service";
import { WaitlistSettingsService } from "@/services/waitlist-settings.service";

export const dynamic = "force-dynamic";

/** The tab title names the batch /sample is serving. */
export async function generateMetadata(): Promise<Metadata> {
  const state = await SampleRequestService.pageState(db, new Date());

  return { title: state.kind === "none" ? "Samples" : batchCopy(state.batch).pageTitle };
}

/** `/sample`: reads the batch on every request, so changes in admin apply at once. */
export default async function SampleRoute() {
  const now = new Date();
  const [state, closesAt] = await Promise.all([SampleRequestService.pageState(db, now), WaitlistSettingsService.closesAtOrOpen(db)]);

  // snap.js only where Snap can open: a Xendit or bank-transfer batch never loads it.
  const takesMidtrans = state.kind === "open" && state.batch.paymentMethod === "midtrans";

  return <SamplePage state={state} snapScriptUrl={takesMidtrans ? MidtransService.snapScriptUrl(MidtransService.environment()) : null} waitlistWindow={toWaitlistWindow(closesAt, now)} />;
}
