"use server";

import { checkBotId } from "botid/server";
import { headers } from "next/headers";

import { SampleEmailCheck } from "@/app/utils/sample-state";
import { normalizeEmail } from "@/app/utils/subscriber-input";
import { db } from "@/db/client";
import { isAdmin } from "@/lib/admin-session";
import { clientKey, createRateLimiter } from "@/lib/rate-limit";
import { SampleRequestService } from "@/services/sample-request.service";

const allow = createRateLimiter({ windowMs: 10 * 60_000, maxAttempts: 20 });

/**
 * Step 1's early check: does this email already own a box, and is there still a box to claim? Fails open, because
 * the claim refuses a duplicate or a full batch anyway. It says whether an email claimed samples, as the submit does.
 */
export async function checkSampleEmailAction(rawEmail: string): Promise<SampleEmailCheck> {
  const email = normalizeEmail(rawEmail);
  if (email === null || (await checkBotId()).isBot || !allow(clientKey(await headers()))) {
    return SampleEmailCheck.Ok;
  }
  try {
    // A founder session places test orders, so it is checked against test rows, as the claim does.
    const isTest = await isAdmin();
    if (await SampleRequestService.hasClaim(db, email, { isTest })) return SampleEmailCheck.Taken;
    // Test orders never count toward capacity, so a founder is never stopped by a full batch.
    if (!isTest && (await SampleRequestService.pageState(db, new Date())).kind !== "open") return SampleEmailCheck.Full;
    return SampleEmailCheck.Ok;
  } catch (error) {
    console.error("[check-sample-email] unexpected failure", error);
    return SampleEmailCheck.Ok;
  }
}
