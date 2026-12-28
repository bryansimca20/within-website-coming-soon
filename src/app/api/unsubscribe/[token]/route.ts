import { redirect } from "next/navigation";

import { db } from "@/db/client";
import { EarlyAccessService, TEST_UNSUBSCRIBE_TOKEN } from "@/services/early-access.service";
import { ShopifyCustomerService } from "@/services/shopify-customer.service";

export const dynamic = "force-dynamic";

interface UnsubscribeRouteContext {
  params: Promise<{ token: string }>;
}

/** One-click unsubscribe: mail apps post here from their own Unsubscribe button (RFC 8058). The token is the proof. */
export async function POST(_request: Request, { params }: UnsubscribeRouteContext) {
  const { token } = await params;
  if (token === TEST_UNSUBSCRIBE_TOKEN || (await EarlyAccessService.unsubscribe(db, token, ShopifyCustomerService.unsubscribe, new Date()))) {
    return Response.json({ ok: true });
  }

  return Response.json({ error: "unknown" }, { status: 404 });
}

/** Someone opened the address in a browser: show them the page with the button. */
export async function GET(_request: Request, { params }: UnsubscribeRouteContext) {
  redirect(`/unsubscribe/${encodeURIComponent((await params).token)}`);
}
