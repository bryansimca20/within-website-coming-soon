"use server";

import { redirect } from "next/navigation";

import { readFormField } from "@/app/utils/form-field";
import { db } from "@/db/client";
import { EarlyAccessService, TEST_UNSUBSCRIBE_TOKEN } from "@/services/early-access.service";
import { ShopifyCustomerService } from "@/services/shopify-customer.service";

/** The button on the unsubscribe page. The link alone does nothing, because mail scanners open every link. */
export async function unsubscribeAction(formData: FormData): Promise<void> {
  const token = readFormField(formData, "token");
  if (token !== TEST_UNSUBSCRIBE_TOKEN) {
    await EarlyAccessService.unsubscribe(db, token, ShopifyCustomerService.unsubscribe, new Date());
  }
  redirect(`/unsubscribe/${encodeURIComponent(token)}?done=1`);
}
