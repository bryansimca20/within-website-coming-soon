import { describe, expect, test } from "vitest";

import { XENDIT_QRIS_CHANNEL, XenditService } from "./xendit.service";

const INPUT = {
  orderId: "WS-B01-001-AB12CD",
  amount: 10000,
  expiresAt: new Date("2026-10-21T03:00:00Z"),
  description: "Shipping: JNE Reguler",
  returnUrl: "https://www.getwithin.id/sample/r/token",
  customerName: "Fanny",
};

/** A `GET /sessions/{id}` body as Xendit documents it, after a QRIS payment. */
const COMPLETED_BODY = {
  payment_session_id: "ps-661f87c614802d6c402cd82d",
  reference_id: "WS-B01-001-AB12CD",
  session_type: "PAY",
  currency: "IDR",
  amount: 10000,
  country: "ID",
  mode: "PAYMENT_LINK",
  status: "COMPLETED",
  payment_link_url: "https://checkout.xendit.co/sessions/ps-661f87c614802d6c402cd82d",
  payment_id: "py-ac1fcd3e-21c5-4c70-bb06-fa3c34e19e0c",
};

describe("XenditService.buildSessionPayload", () => {
  test("asks for a one-time QRIS payment of the courier fee until the hold ends", () => {
    const payload = XenditService.buildSessionPayload(INPUT);

    expect(payload).toMatchObject({
      reference_id: "WS-B01-001-AB12CD",
      session_type: "PAY",
      mode: "PAYMENT_LINK",
      amount: 10000,
      currency: "IDR",
      country: "ID",
      capture_method: "AUTOMATIC",
      locale: "en",
      allowed_payment_channels: [XENDIT_QRIS_CHANNEL],
      expires_at: "2026-10-21T03:00:00.000Z",
      description: "Shipping: JNE Reguler",
      success_return_url: "https://www.getwithin.id/sample/r/token",
      cancel_return_url: "https://www.getwithin.id/sample/r/token",
    });
  });

  test("names the customer by first name only, under an id unique to the attempt", () => {
    expect(XenditService.buildSessionPayload(INPUT).customer).toEqual({
      type: "INDIVIDUAL",
      reference_id: "WSB01001AB12CD",
      individual_detail: { given_names: "Fanny" },
    });
  });

  test("strips the characters Xendit refuses from the first name, with a fallback when none are left", () => {
    const given = (customerName: string) =>
      (XenditService.buildSessionPayload({ ...INPUT, customerName }).customer as { individual_detail: { given_names: string } }).individual_detail
        .given_names;

    expect(given("Nur'aini")).toBe("Nuraini");
    expect(given("  Siti  Ayu ")).toBe("Siti Ayu");
    expect(given("Зоя")).toBe("Sampler");
  });
});

describe("XenditService.parseSession", () => {
  test("reads the id, our reference, the status, the page and the payment id", () => {
    expect(XenditService.parseSession(COMPLETED_BODY)).toEqual({
      sessionId: "ps-661f87c614802d6c402cd82d",
      referenceId: "WS-B01-001-AB12CD",
      status: "COMPLETED",
      url: "https://checkout.xendit.co/sessions/ps-661f87c614802d6c402cd82d",
      paymentId: "py-ac1fcd3e-21c5-4c70-bb06-fa3c34e19e0c",
    });
  });

  test("an active session has no payment id yet", () => {
    expect(XenditService.parseSession({ ...COMPLETED_BODY, status: "ACTIVE", payment_id: null })).toMatchObject({ status: "ACTIVE", paymentId: null });
  });

  test("anything without the required strings is not a session", () => {
    expect(XenditService.parseSession(null)).toBeNull();
    expect(XenditService.parseSession("x")).toBeNull();
    expect(XenditService.parseSession({ ...COMPLETED_BODY, status: undefined })).toBeNull();
  });
});

describe("XenditService.toPaymentStatus", () => {
  test("maps each session status onto the stored attempt status", () => {
    expect(XenditService.toPaymentStatus("ACTIVE")).toBe("pending");
    expect(XenditService.toPaymentStatus("COMPLETED")).toBe("settlement");
    expect(XenditService.toPaymentStatus("EXPIRED")).toBe("expire");
    expect(XenditService.toPaymentStatus("CANCELED")).toBe("cancel");
    expect(XenditService.toPaymentStatus("SOMETHING_NEW")).toBe("failure");
  });

  test("only a completed session is paid, and only expired or cancelled ones are over", () => {
    expect(XenditService.isPaid("COMPLETED")).toBe(true);
    expect(XenditService.isPaid("ACTIVE")).toBe(false);
    expect(XenditService.isOver("EXPIRED")).toBe(true);
    expect(XenditService.isOver("CANCELED")).toBe(true);
    expect(XenditService.isOver("COMPLETED")).toBe(false);
  });
});

describe("XenditService.verifyCallbackToken", () => {
  test("accepts only the exact configured token", () => {
    expect(XenditService.verifyCallbackToken("abc", "abc")).toBe(true);
    expect(XenditService.verifyCallbackToken("abd", "abc")).toBe(false);
    expect(XenditService.verifyCallbackToken("ab", "abc")).toBe(false);
    expect(XenditService.verifyCallbackToken(null, "abc")).toBe(false);
  });

  test("an empty configured token never matches, not even an empty header", () => {
    expect(XenditService.verifyCallbackToken("", "")).toBe(false);
  });
});

describe("XenditService.isConfigured", () => {
  test("needs both the secret key and the callback token", () => {
    expect(XenditService.isConfigured({ XENDIT_SECRET_KEY: "xnd_development_x", XENDIT_CALLBACK_TOKEN: "t" })).toBe(true);
    expect(XenditService.isConfigured({ XENDIT_SECRET_KEY: " ", XENDIT_CALLBACK_TOKEN: "t" })).toBe(false);
    expect(XenditService.isConfigured({ XENDIT_SECRET_KEY: "xnd_development_x" })).toBe(false);
    expect(XenditService.isConfigured({})).toBe(false);
  });
});
