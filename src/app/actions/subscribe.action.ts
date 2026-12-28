"use server";

import { checkBotId } from "botid/server";

import {
  HONEYPOT_TIMESTAMP_FIELD,
  HONEYPOT_TRAP_FIELD,
  isHoneypotTripped,
} from "@/app/utils/honeypot";
import {
  GENERIC_ERROR_MESSAGE,
  SubscribeStatus,
  type SubscribeState,
} from "@/app/utils/subscribe-state";
import { parseSubscriberInput } from "@/app/utils/subscriber-input";
import { isWaitlistClosed } from "@/app/utils/waitlist-window";
import { formatClosedMessage } from "@/components/waitlist/utils/waitlist-copy";
import { db } from "@/db/client";
import { ShopifyCustomerService, SubscribeOutcome } from "@/services/shopify-customer.service";
import { WaitlistSettingsService } from "@/services/waitlist-settings.service";
import { readFormField } from "@/app/utils/form-field";

/**
 * Adds one address to the pre-launch list in Shopify.
 * Reachable by direct POST, so it re-validates everything the form already checked.
 */
export async function subscribeAction(formData: FormData): Promise<SubscribeState> {
  const verification = await checkBotId();
  if (verification.isBot) {
    return { status: SubscribeStatus.Error, message: GENERIC_ERROR_MESSAGE, field: null };
  }

  const tripped = isHoneypotTripped({
    trap: readFormField(formData, HONEYPOT_TRAP_FIELD),
    renderedAt: readFormField(formData, HONEYPOT_TIMESTAMP_FIELD),
    now: Date.now(),
  });
  // Report success to automated submissions so they do not learn they were caught.
  if (tripped) {
    return { status: SubscribeStatus.Success };
  }

  const parsed = parseSubscriberInput({
    fullName: readFormField(formData, "fullName"),
    email: readFormField(formData, "email"),
    instagramHandle: readFormField(formData, "instagramHandle"),
  });
  if (!parsed.ok) {
    return { status: SubscribeStatus.Error, message: parsed.message, field: parsed.field };
  }

  const { closesAt } = await WaitlistSettingsService.datesOrNone(db);
  if (closesAt !== null && isWaitlistClosed(closesAt, new Date())) {
    return { status: SubscribeStatus.Error, message: formatClosedMessage(closesAt), field: null };
  }

  try {
    const outcome = await ShopifyCustomerService.createPrelaunchSubscriber({
      firstName: parsed.firstName,
      lastName: parsed.lastName,
      email: parsed.email,
      instagramHandle: parsed.instagramHandle,
      consentedAt: new Date().toISOString(),
    });

    if (outcome === SubscribeOutcome.Failed) {
      return { status: SubscribeStatus.Error, message: GENERIC_ERROR_MESSAGE, field: null };
    }

    // A duplicate address is reported as success; saying otherwise leaks who is registered.
    return { status: SubscribeStatus.Success };
  } catch (error) {
    console.error("[subscribe] unexpected failure", error);

    return { status: SubscribeStatus.Error, message: GENERIC_ERROR_MESSAGE, field: null };
  }
}
