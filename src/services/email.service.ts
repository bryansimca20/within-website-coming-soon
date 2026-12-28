import "server-only";

import { requireEnv } from "@/lib/env";

/** One outbound email. */
export interface IEmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Extra mail headers, such as `List-Unsubscribe`. */
  headers?: Record<string, string>;
  /** Resend answers a repeat of the same key within 24 hours without sending again. */
  idempotencyKey?: string;
}

/** What Resend did with one email, in the terms a bulk send needs to decide what happens next. */
export type EmailOutcome =
  | { kind: "sent"; id: string | null }
  /** This key already went out, with other words: the person has their email. */
  | { kind: "duplicate" }
  /** Only this address is the problem. */
  | { kind: "bad-address"; message: string }
  /** Definitely not sent, and the next one would fail the same way. */
  | { kind: "stopped"; reason: "daily-quota" | "monthly-quota" | "rate" | "refused" }
  /** No clear answer (timeout, 5xx): it may or may not have gone out. */
  | { kind: "unknown" };

/** A hung provider must not hang a visitor or a webhook. */
const REQUEST_TIMEOUT_MS = 8_000;

const RESEND_URL = "https://api.resend.com/emails";

/** Reads Resend's error body, documented at resend.com/docs/api-reference/errors. */
export function classifyFailure(status: number, body: string): EmailOutcome {
  let name = "";
  let message = "";
  try {
    const parsed: { name?: unknown; message?: unknown } = JSON.parse(body);
    name = typeof parsed.name === "string" ? parsed.name : "";
    message = typeof parsed.message === "string" ? parsed.message : "";
  } catch {
    // Not JSON: the status alone decides.
  }

  if (status === 409) return name === "invalid_idempotent_request" ? { kind: "duplicate" } : { kind: "unknown" };
  if (status === 429) {
    if (name === "daily_quota_exceeded") return { kind: "stopped", reason: "daily-quota" };
    if (name === "monthly_quota_exceeded") return { kind: "stopped", reason: "monthly-quota" };
    return { kind: "stopped", reason: "rate" };
  }
  if (status >= 500) return { kind: "unknown" };
  if ((status === 400 || status === 422) && message.includes("`to`")) return { kind: "bad-address", message };

  return { kind: "stopped", reason: "refused" };
}

/** Sends through Resend. A failure is logged and reported; it never throws into a webhook. */
export class EmailService {
  /** Sends one email and says whether it went out. */
  static async send(message: IEmailMessage): Promise<boolean> {
    return (await EmailService.deliver(message)).kind === "sent";
  }

  /** Sends one email and reports exactly what Resend did with it. */
  static async deliver(message: IEmailMessage): Promise<EmailOutcome> {
    const replyTo = process.env.SAMPLE_EMAIL_REPLY_TO ?? "";

    try {
      const response = await fetch(RESEND_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${requireEnv("RESEND_API_KEY")}`,
          "Content-Type": "application/json",
          ...(message.idempotencyKey === undefined ? {} : { "Idempotency-Key": message.idempotencyKey }),
        },
        body: JSON.stringify({
          from: requireEnv("SAMPLE_EMAIL_FROM"),
          to: [message.to],
          ...(replyTo === "" ? {} : { reply_to: replyTo }),
          subject: message.subject,
          html: message.html,
          text: message.text,
          ...(message.headers === undefined ? {} : { headers: message.headers }),
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        const body = await response.text();
        console.error("[email] send failed", response.status, body);
        return classifyFailure(response.status, body);
      }

      // Accepted. A body that can't be read must not turn a sent email into an unclear one.
      const accepted: { id?: unknown } | null = await response.json().catch(() => null);
      return { kind: "sent", id: typeof accepted?.id === "string" ? accepted.id : null };
    } catch (error) {
      console.error("[email] send threw", error);
      return { kind: "unknown" };
    }
  }
}
