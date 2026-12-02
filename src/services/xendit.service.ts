import "server-only";

import { timingSafeEqual } from "node:crypto";

import type { SamplePaymentStatus } from "@/db/schema";
import { requireEnv } from "@/lib/env";

/** One host for test and live mode: the secret key decides which. */
export const XENDIT_API = "https://api.xendit.co";

/** The only channel the hosted page offers: any banking or e-wallet app can scan a QRIS code. */
export const XENDIT_QRIS_CHANNEL = "QRIS";

/** A hung provider must not hang a visitor or a webhook. */
const REQUEST_TIMEOUT_MS = 8_000;

const STATUS_MAP: Record<string, SamplePaymentStatus> = {
  ACTIVE: "pending",
  COMPLETED: "settlement",
  EXPIRED: "expire",
  CANCELED: "cancel",
};

/** What the server needs to open one Xendit session for the courier fee. */
export interface ICreateSessionInput {
  orderId: string;
  amount: number;
  /** The end of the request's hold: the session closes with it. */
  expiresAt: Date;
  description: string;
  /** The status page, where Xendit returns the sampler whether they paid or not. */
  returnUrl: string;
  /** The sampler's first name: the only personal detail Xendit gets. */
  customerName: string;
}

/** The fields of a Xendit Payment Session this system reads. */
export interface IXenditSession {
  sessionId: string;
  /** Our order id, sent as `reference_id`. */
  referenceId: string;
  status: string;
  url: string | null;
  /** Set once the session is paid (`py-…`). */
  paymentId: string | null;
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

/** Xendit Payment Sessions: the hosted QRIS page, its status, and cancelling it. */
export class XenditService {
  /**
   * The create-session body: a one-time QRIS payment. Xendit requires a customer with alphanumeric names and ids,
   * so it gets the first name stripped to letters, digits and spaces, under the attempt's order id without dashes.
   */
  static buildSessionPayload(input: ICreateSessionInput): Record<string, unknown> {
    const givenNames = input.customerName.replace(/[^A-Za-z0-9 ]/g, "").replace(/\s+/g, " ").trim();

    return {
      reference_id: input.orderId,
      customer: {
        type: "INDIVIDUAL",
        reference_id: input.orderId.replace(/[^A-Za-z0-9]/g, ""),
        individual_detail: { given_names: givenNames === "" ? "Sampler" : givenNames },
      },
      session_type: "PAY",
      mode: "PAYMENT_LINK",
      amount: input.amount,
      currency: "IDR",
      country: "ID",
      capture_method: "AUTOMATIC",
      locale: "en",
      allowed_payment_channels: [XENDIT_QRIS_CHANNEL],
      expires_at: input.expiresAt.toISOString(),
      description: input.description,
      success_return_url: input.returnUrl,
      cancel_return_url: input.returnUrl,
    };
  }

  /** Narrows an unknown JSON body to a session, or null when the required strings are missing. */
  static parseSession(body: unknown): IXenditSession | null {
    if (typeof body !== "object" || body === null) {
      return null;
    }
    const record = body as Record<string, unknown>;
    if (!isString(record.payment_session_id) || !isString(record.reference_id) || !isString(record.status)) {
      return null;
    }

    return {
      sessionId: record.payment_session_id,
      referenceId: record.reference_id,
      status: record.status,
      url: isString(record.payment_link_url) ? record.payment_link_url : null,
      paymentId: isString(record.payment_id) ? record.payment_id : null,
    };
  }

  /** The stored attempt status for a session status; anything unknown is `failure`. */
  static toPaymentStatus(status: string): SamplePaymentStatus {
    return STATUS_MAP[status] ?? "failure";
  }

  /** Only a completed session has taken the money. */
  static isPaid(status: string): boolean {
    return status === "COMPLETED";
  }

  /** The session can no longer be paid. */
  static isOver(status: string): boolean {
    return status === "EXPIRED" || status === "CANCELED";
  }

  /** True only when the header equals the configured token. An empty token never matches. */
  static verifyCallbackToken(header: string | null, expected: string): boolean {
    if (header === null || header === "" || expected === "") {
      return false;
    }
    const given = Buffer.from(header);
    const wanted = Buffer.from(expected);

    return given.length === wanted.length && timingSafeEqual(given, wanted);
  }

  /** Whether this deployment can take Xendit payments: both keys present. */
  static isConfigured(env: Partial<Record<string, string>> = process.env): boolean {
    return [env.XENDIT_SECRET_KEY, env.XENDIT_CALLBACK_TOKEN].every((value) => (value ?? "").trim() !== "");
  }

  /** Basic auth header: the secret key as username, empty password. */
  private static authorization(): string {
    return `Basic ${Buffer.from(`${requireEnv("XENDIT_SECRET_KEY")}:`).toString("base64")}`;
  }

  /** Opens a session. Logs and returns null on any failure; never throws. */
  static async createSession(input: ICreateSessionInput): Promise<{ sessionId: string; url: string } | null> {
    try {
      const response = await fetch(`${XENDIT_API}/sessions`, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: XenditService.authorization() },
        body: JSON.stringify(XenditService.buildSessionPayload(input)),
        cache: "no-store",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) {
        console.error("[xendit] session create failed", response.status, await response.text());
        return null;
      }
      const session = XenditService.parseSession(await response.json());
      if (session === null || session.url === null) {
        console.error("[xendit] session create returned an unexpected body", input.orderId);
        return null;
      }

      return { sessionId: session.sessionId, url: session.url };
    } catch (error) {
      console.error("[xendit] session create threw", error);
      return null;
    }
  }

  /** Reads a session's current state from Xendit. Logs and returns null on any failure. A page can ask for a shorter wait. */
  static async fetchSession(sessionId: string, timeoutMs: number = REQUEST_TIMEOUT_MS): Promise<IXenditSession | null> {
    try {
      const response = await fetch(`${XENDIT_API}/sessions/${encodeURIComponent(sessionId)}`, {
        headers: { Accept: "application/json", Authorization: XenditService.authorization() },
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        console.error("[xendit] session fetch failed", sessionId, response.status, await response.text());
        return null;
      }

      return XenditService.parseSession(await response.json());
    } catch (error) {
      console.error("[xendit] session fetch threw", error);
      return null;
    }
  }

  /** Cancels an active session so it cannot be paid. False, with a log line, when Xendit refuses or the call fails. */
  static async cancelSession(sessionId: string): Promise<boolean> {
    try {
      const response = await fetch(`${XENDIT_API}/sessions/${encodeURIComponent(sessionId)}/cancel`, {
        method: "POST",
        headers: { Accept: "application/json", Authorization: XenditService.authorization() },
        cache: "no-store",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) {
        console.error("[xendit] session cancel refused", sessionId, response.status, await response.text());
        return false;
      }

      return true;
    } catch (error) {
      console.error("[xendit] session cancel threw", error);
      return false;
    }
  }
}
