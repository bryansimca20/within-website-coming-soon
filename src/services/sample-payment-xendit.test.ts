import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { SampleDatabase } from "@/db/database";
import { type SampleBatch, sampleBatches, type SamplePayment, type SampleRequest } from "@/db/schema";

import { makeTestDb } from "../../test/sample-db";
import { minutesAfter, NOW, sampleValues } from "../../test/sample-fixtures";
import { MidtransService } from "./midtrans.service";
import { SamplePaymentService } from "./sample-payment.service";
import { SampleRequestService } from "./sample-request.service";
import { type IXenditSession, XenditService } from "./xendit.service";

const RETURN_URL = "https://www.getwithin.id/sample/r/token";

let db: SampleDatabase;
let close: () => Promise<void>;
let batch: SampleBatch;
let request: SampleRequest;
let createSession: ReturnType<typeof vi.spyOn>;
let sessionCount = 0;

beforeEach(async () => {
  const handle = await makeTestDb();
  db = handle.db;
  close = () => handle.pg.close();
  await db.update(sampleBatches).set({ paymentMethod: "xendit" }).where(eq(sampleBatches.id, "b01"));
  const open = await SampleRequestService.getOpenBatch(db);
  if (open === null) throw new Error("no batch");
  batch = open;
  const result = await SampleRequestService.claim(db, "b01", sampleValues(), NOW);
  if (result.kind !== "claimed") throw new Error(result.kind);
  request = result.request;
  sessionCount = 0;
  createSession = vi.spyOn(XenditService, "createSession").mockImplementation(async () => {
    sessionCount += 1;
    const sessionId = `ps-${String(sessionCount).padStart(24, "0")}`;
    return { sessionId, url: `https://checkout-staging.xendit.co/sessions/${sessionId}` };
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await close();
});

/** The session Xendit would report for an attempt. */
function session(attempt: SamplePayment, status: string, paymentId: string | null = null): IXenditSession {
  return { sessionId: attempt.xenditSessionId ?? "", referenceId: attempt.midtransOrderId, status, url: attempt.snapRedirectUrl, paymentId };
}

async function xenditAttempt(forRequest: SampleRequest = request, at: Date = NOW): Promise<SamplePayment> {
  const attempt = await SamplePaymentService.createAttempt(db, forRequest, batch, at, RETURN_URL, "xendit");
  if (attempt === null) throw new Error("no attempt");
  return attempt;
}

describe("SamplePaymentService.providerFor", () => {
  test("a request's latest attempt decides, even after its batch switched to Xendit", async () => {
    vi.spyOn(MidtransService, "createSnapTransaction").mockResolvedValue({ token: "snap", redirectUrl: "https://app.midtrans.com/x" });
    const midtrans = await SamplePaymentService.createAttempt(db, request, batch, NOW, RETURN_URL, "midtrans");

    expect(SamplePaymentService.providerFor(batch, midtrans)).toBe("midtrans");
  });

  test("with no attempt yet, the batch method decides", () => {
    expect(SamplePaymentService.providerFor(batch, null)).toBe("xendit");
    expect(SamplePaymentService.providerFor({ ...batch, paymentMethod: "midtrans" }, null)).toBe("midtrans");
  });
});

describe("SamplePaymentService.createAttempt through Xendit", () => {
  test("stores a pending Xendit attempt that closes with the hold", async () => {
    const attempt = await xenditAttempt();

    expect(attempt).toMatchObject({
      provider: "xendit",
      status: "pending",
      grossAmount: 10000,
      snapToken: null,
      xenditSessionId: "ps-000000000000000000000001",
      snapRedirectUrl: "https://checkout-staging.xendit.co/sessions/ps-000000000000000000000001",
    });
    expect(attempt.midtransOrderId).toMatch(/^WS-B01-001-[A-Z0-9]{6}$/);
    expect(createSession).toHaveBeenCalledWith({
      orderId: attempt.midtransOrderId,
      amount: 10000,
      expiresAt: request.expiresAt,
      description: "Shipping: JNE Reguler",
      returnUrl: RETURN_URL,
      customerName: "Fanny",
    });
  });

  test("returns null and stores nothing when Xendit refuses", async () => {
    createSession.mockResolvedValue(null);

    expect(await SamplePaymentService.createAttempt(db, request, batch, NOW, RETURN_URL, "xendit")).toBeNull();
    expect(createSession).toHaveBeenCalledTimes(1);
    expect(await SamplePaymentService.latestForRequest(db, request.id)).toBeNull();
  });
});

describe("SamplePaymentService.applyXenditSession", () => {
  test("a completed session pays the request once, then reads as an update", async () => {
    const attempt = await xenditAttempt();

    const first = await SamplePaymentService.applyXenditSession(db, session(attempt, "COMPLETED", "py-1"), minutesAfter(5));
    const replay = await SamplePaymentService.applyXenditSession(db, session(attempt, "COMPLETED", "py-1"), minutesAfter(6));

    expect(first.kind).toBe("paid");
    expect(replay.kind).toBe("updated");
    expect(await SamplePaymentService.latestForRequest(db, request.id)).toMatchObject({
      status: "settlement",
      transactionId: "py-1",
      paymentType: "QRIS",
    });
    expect((await SampleRequestService.findById(db, request.id))?.status).toBe("paid");
  });

  test("an expiry after the payment leaves the attempt settled and the request paid", async () => {
    const attempt = await xenditAttempt();
    await SamplePaymentService.applyXenditSession(db, session(attempt, "COMPLETED", "py-1"), minutesAfter(5));

    await SamplePaymentService.applyXenditSession(db, session(attempt, "EXPIRED"), minutesAfter(6));

    expect((await SamplePaymentService.latestForRequest(db, request.id))?.status).toBe("settlement");
    expect((await SampleRequestService.findById(db, request.id))?.status).toBe("paid");
  });

  test("an expiry ends the attempt and leaves the hold open", async () => {
    const attempt = await xenditAttempt();

    const result = await SamplePaymentService.applyXenditSession(db, session(attempt, "EXPIRED"), minutesAfter(5));

    expect(result.kind).toBe("updated");
    expect((await SamplePaymentService.latestForRequest(db, request.id))?.status).toBe("expire");
    expect((await SampleRequestService.findById(db, request.id))?.status).toBe("pending_payment");
  });

  test("an unknown session is reported as unknown", async () => {
    const result = await SamplePaymentService.applyXenditSession(
      db,
      { sessionId: "ps-unknown", referenceId: "WS-B99-001-XXXXXX", status: "COMPLETED", url: null, paymentId: "py-1" },
      NOW
    );

    expect(result.kind).toBe("unknown");
  });
});

describe("SamplePaymentService.applyXenditSession when the request should not be paid", () => {
  test("a payment on a cancelled request writes one refund note, even when Xendit repeats itself", async () => {
    const attempt = await xenditAttempt();
    await SampleRequestService.setStatus(db, request.id, "cancelled", { adminNote: "Founder note" });

    const first = await SamplePaymentService.applyXenditSession(db, session(attempt, "COMPLETED", "py-1"), minutesAfter(5));
    await SamplePaymentService.applyXenditSession(db, session(attempt, "COMPLETED", "py-1"), minutesAfter(6));

    expect(first.kind).toBe("refund");
    const after = await SampleRequestService.findById(db, request.id);
    expect(after?.status).toBe("cancelled");
    expect(after?.adminNote?.match(/REFUND DUE/g)).toHaveLength(1);
    expect(after?.adminNote).toContain(`REFUND DUE: ${attempt.midtransOrderId}`);
  });

  test("the same email paying a replaced hold and its new one gets one box and a refund note", async () => {
    const first = await xenditAttempt();
    const second = await SampleRequestService.claim(db, "b01", sampleValues(), minutesAfter(1));
    if (second.kind !== "claimed") throw new Error(second.kind);
    const secondAttempt = await xenditAttempt(second.request, minutesAfter(1));

    const paid = await SamplePaymentService.applyXenditSession(db, session(first, "COMPLETED", "py-1"), minutesAfter(2));
    const late = await SamplePaymentService.applyXenditSession(db, session(secondAttempt, "COMPLETED", "py-2"), minutesAfter(3));

    expect(paid.kind).toBe("paid");
    expect(late.kind).toBe("refund");
    expect((await SampleRequestService.findById(db, second.request.id))?.adminNote).toContain(`REFUND DUE: ${secondAttempt.midtransOrderId}`);
  });
});

describe("SamplePaymentService.applyXenditSession when a paid request is paid again", () => {
  test("a second attempt that settles after the first is flagged for refund, and the first never is", async () => {
    const first = await xenditAttempt();
    await SamplePaymentService.applyXenditSession(db, session(first, "COMPLETED", "py-1"), minutesAfter(2));
    const second = await xenditAttempt(request, minutesAfter(3));

    const late = await SamplePaymentService.applyXenditSession(db, session(second, "COMPLETED", "py-2"), minutesAfter(4));
    const replayOfFirst = await SamplePaymentService.applyXenditSession(db, session(first, "COMPLETED", "py-1"), minutesAfter(5));

    expect(late.kind).toBe("refund");
    expect(replayOfFirst.kind).toBe("updated");
    const note = (await SampleRequestService.findById(db, request.id))?.adminNote ?? "";
    expect(note).toContain(`REFUND DUE: ${second.midtransOrderId}`);
    expect(note).not.toContain(`REFUND DUE: ${first.midtransOrderId}`);
  });
});

describe("SamplePaymentService.syncPendingXendit", () => {
  test("a sampler back from Xendit without paying keeps the hold, and Pay now reuses the same session", async () => {
    const attempt = await xenditAttempt();
    const fetchSession = vi.spyOn(XenditService, "fetchSession").mockResolvedValue(session(attempt, "ACTIVE"));

    const synced = await SamplePaymentService.syncPendingXendit(db, request, minutesAfter(5));
    const reopened = await SamplePaymentService.reopen(db, request, batch, minutesAfter(6), RETURN_URL);

    expect(synced?.kind).toBe("updated");
    expect((await SampleRequestService.findById(db, request.id))?.status).toBe("pending_payment");
    expect(reopened.kind === "token" && reopened.payment.id).toBe(attempt.id);
    expect(createSession).toHaveBeenCalledTimes(1);
    expect(fetchSession).toHaveBeenCalledWith(attempt.xenditSessionId);
  });

  test("a payment made in the last seconds of the hold still pays it after the hold lapsed", async () => {
    await xenditAttempt();
    const lapsed = await SampleRequestService.markExpiredIfLapsed(db, request, minutesAfter(24 * 60 + 1));
    expect(lapsed.status).toBe("expired");
    const latest = await SamplePaymentService.latestForRequest(db, request.id);
    if (latest === null) throw new Error("no attempt");
    vi.spyOn(XenditService, "fetchSession").mockResolvedValue(session(latest, "COMPLETED", "py-1"));

    const synced = await SamplePaymentService.syncPendingXendit(db, lapsed, minutesAfter(24 * 60 + 1));

    expect(synced?.kind).toBe("paid");
    expect((await SampleRequestService.findById(db, request.id))?.status).toBe("paid");
  });

  test("a completed session pays the request", async () => {
    const attempt = await xenditAttempt();
    vi.spyOn(XenditService, "fetchSession").mockResolvedValue(session(attempt, "COMPLETED", "py-1"));

    const synced = await SamplePaymentService.syncPendingXendit(db, request, minutesAfter(5));

    expect(synced?.kind).toBe("paid");
  });

  test("changes nothing when Xendit cannot be reached", async () => {
    await xenditAttempt();
    vi.spyOn(XenditService, "fetchSession").mockResolvedValue(null);

    expect(await SamplePaymentService.syncPendingXendit(db, request, minutesAfter(5))).toBeNull();
    expect((await SamplePaymentService.latestForRequest(db, request.id))?.status).toBe("pending");
    expect((await SampleRequestService.findById(db, request.id))?.status).toBe("pending_payment");
  });

  test("does not ask Xendit about a Midtrans attempt or a paid request", async () => {
    vi.spyOn(MidtransService, "createSnapTransaction").mockResolvedValue({ token: "snap", redirectUrl: "https://app.midtrans.com/x" });
    const fetchSession = vi.spyOn(XenditService, "fetchSession");
    await SamplePaymentService.createAttempt(db, request, batch, NOW, RETURN_URL, "midtrans");

    expect(await SamplePaymentService.syncPendingXendit(db, request, minutesAfter(5))).toBeNull();
    await SampleRequestService.markPaid(db, request.id, minutesAfter(6));
    const paid = await SampleRequestService.findById(db, request.id);
    if (paid === null) throw new Error("no request");
    expect(await SamplePaymentService.syncPendingXendit(db, paid, minutesAfter(7))).toBeNull();
    expect(fetchSession).not.toHaveBeenCalled();
  });
});

describe("SamplePaymentService.reopen for Xendit attempts", () => {
  test("opens a new session once Xendit says the open one expired", async () => {
    const first = await xenditAttempt();
    vi.spyOn(XenditService, "fetchSession").mockResolvedValue(session(first, "EXPIRED"));

    const result = await SamplePaymentService.reopen(db, request, batch, minutesAfter(20), RETURN_URL);

    expect(result.kind).toBe("token");
    if (result.kind !== "token") return;
    expect(result.payment).toMatchObject({ provider: "xendit", xenditSessionId: "ps-000000000000000000000002" });
  });

  test("reports the request as newly paid when Xendit already completed it", async () => {
    const first = await xenditAttempt();
    vi.spyOn(XenditService, "fetchSession").mockResolvedValue(session(first, "COMPLETED", "py-1"));

    const result = await SamplePaymentService.reopen(db, request, batch, minutesAfter(5), RETURN_URL);

    expect(result.kind).toBe("paid");
  });

  test("a Midtrans request keeps paying through Midtrans after its batch switched to Xendit", async () => {
    vi.spyOn(MidtransService, "createSnapTransaction").mockResolvedValue({ token: "snap", redirectUrl: "https://app.midtrans.com/x" });
    const first = await SamplePaymentService.createAttempt(db, request, batch, NOW, RETURN_URL, "midtrans");
    if (first === null) throw new Error("no attempt");
    vi.spyOn(MidtransService, "fetchStatus").mockResolvedValue({
      order_id: first.midtransOrderId,
      status_code: "407",
      gross_amount: "10000.00",
      transaction_status: "expire",
      signature_key: "unchecked-here",
    });

    const result = await SamplePaymentService.reopen(db, request, batch, minutesAfter(20), RETURN_URL);

    expect(result.kind === "token" && result.payment.provider).toBe("midtrans");
    expect(createSession).not.toHaveBeenCalled();
  });
});

describe("SamplePaymentService.cancelForRequest with a Xendit attempt", () => {
  test("cancels the open session", async () => {
    const attempt = await xenditAttempt();
    const cancel = vi.spyOn(XenditService, "cancelSession").mockResolvedValue(true);

    await SamplePaymentService.cancelForRequest(db, request.id, minutesAfter(5));

    expect(cancel).toHaveBeenCalledWith(attempt.xenditSessionId);
    expect((await SamplePaymentService.latestForRequest(db, request.id))?.status).toBe("cancel");
  });

  test("leaves the attempt pending when Xendit refuses the cancel", async () => {
    await xenditAttempt();
    vi.spyOn(XenditService, "cancelSession").mockResolvedValue(false);

    await SamplePaymentService.cancelForRequest(db, request.id, minutesAfter(5));

    expect((await SamplePaymentService.latestForRequest(db, request.id))?.status).toBe("pending");
  });
});
