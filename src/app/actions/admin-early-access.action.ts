"use server";

import { revalidatePath } from "next/cache";

import { parseEarlyAccessInput } from "@/app/utils/early-access-input";
import type { EarlyAccessSaveState, EarlyAccessStartResult, EarlyAccessStepResult, EarlyAccessTestState } from "@/app/utils/early-access-state";
import { readFormField } from "@/app/utils/form-field";
import { normalizeEmail } from "@/app/utils/subscriber-input";
import { db } from "@/db/client";
import { requireAdmin } from "@/lib/admin-session";
import { isLiveSite } from "@/lib/site";
import { EarlyAccessService, selectMembers, sendBlocker, TEST_FIRST_NAME, TEST_UNSUBSCRIBE_TOKEN } from "@/services/early-access.service";
import { EmailService } from "@/services/email.service";
import { ShopifyCustomerService } from "@/services/shopify-customer.service";

const PAGE = "/admin/early-access";
const CHANGED_MESSAGE = "The email was changed in the meantime. Reload the page and check it again.";
const NOT_LIVE_MESSAGE = "The waitlist can only be emailed from the live site.";

/** Saves the shop address, password, opening time and who is included. */
export async function saveEarlyAccessAction(_previous: EarlyAccessSaveState, formData: FormData): Promise<EarlyAccessSaveState> {
  await requireAdmin();
  const parsed = parseEarlyAccessInput({
    shopUrl: readFormField(formData, "shopUrl"),
    shopPassword: readFormField(formData, "shopPassword"),
    opensAt: readFormField(formData, "opensAt"),
    includeSamplers: formData.get("includeSamplers") === "on",
  });
  if (!parsed.ok) {
    return { error: parsed.message };
  }
  await EarlyAccessService.saveSettings(db, parsed.settings, new Date());
  revalidatePath(PAGE);

  return { saved: true };
}

/** Sends the saved version to one typed address. Nobody on the waitlist is touched. */
export async function sendEarlyAccessTestAction(_previous: EarlyAccessTestState, formData: FormData): Promise<EarlyAccessTestState> {
  await requireAdmin();
  const email = normalizeEmail(readFormField(formData, "email"));
  if (email === null) {
    return { error: "Type an email address." };
  }
  const now = new Date();
  const settings = await EarlyAccessService.settings(db);
  const message = EarlyAccessService.buildMessage(settings, { email, firstName: TEST_FIRST_NAME, isSampler: false, token: TEST_UNSUBSCRIBE_TOKEN }, now);
  if (!(await EmailService.send({ ...message, subject: `[Test] ${message.subject}` }))) {
    return { error: "Resend didn't send it. Check the address, then the logs." };
  }
  await EarlyAccessService.markTested(db, settings, email, now);
  revalidatePath(PAGE);

  return { sentTo: email };
}

/**
 * Lines the waitlist up after the founder confirmed. Reads Shopify again, and refuses when the list or the email is
 * no longer what they confirmed. Sends nothing itself.
 */
export async function startEarlyAccessSendAction(version: string, confirmedCount: number): Promise<EarlyAccessStartResult> {
  await requireAdmin();
  if (!isLiveSite()) {
    return { ok: false, message: NOT_LIVE_MESSAGE };
  }
  const now = new Date();
  const settings = await EarlyAccessService.settings(db);
  if (settings.updatedAt.toISOString() !== version) {
    return { ok: false, message: CHANGED_MESSAGE };
  }
  const blocker = sendBlocker(settings, now);
  if (blocker !== null) {
    return { ok: false, message: blocker };
  }
  const list = await ShopifyCustomerService.listPrelaunchCustomers();
  if (!list.ok) {
    return { ok: false, message: "Shopify didn't give us the waitlist. Nothing was sent. Try again in a minute." };
  }
  const { members } = selectMembers(list.customers, settings.includeSamplers);
  const { remaining } = await EarlyAccessService.progress(db, members, now);
  if (remaining !== confirmedCount) {
    return { ok: false, message: `The list changed: it's ${remaining} now, not ${confirmedCount}. Nothing was sent. Reload the page and confirm again.` };
  }
  await EarlyAccessService.queue(db, members);

  return { ok: true };
}

/** Sends to the next group of people in line. The page calls it until nobody is left or it says it stopped. */
export async function sendEarlyAccessStepAction(version: string): Promise<EarlyAccessStepResult> {
  await requireAdmin();
  const now = new Date();
  const settings = await EarlyAccessService.settings(db);
  const refusal = !isLiveSite() ? NOT_LIVE_MESSAGE : settings.updatedAt.toISOString() !== version ? CHANGED_MESSAGE : sendBlocker(settings, now);
  if (refusal !== null) {
    return { sent: 0, remaining: 0, stopped: refusal };
  }

  const step = await EarlyAccessService.sendStep(db, settings, EmailService.deliver, now);

  return { sent: step.sent, remaining: step.waiting, stopped: step.stopped };
}
