import { db } from "@/db/client";
import { WebhookHandlers } from "@/services/webhook-handlers.service";

/** Xendit Payment Session webhook. Set this URL for Payment Session events in the Xendit dashboard. */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  // Not requireEnv: a deployment without the token must answer 401, not crash.
  const expectedToken = process.env.XENDIT_CALLBACK_TOKEN?.trim() ?? "";
  const { status } = await WebhookHandlers.handleXendit(db, body, request.headers.get("x-callback-token"), expectedToken, new Date());

  return new Response(null, { status });
}
