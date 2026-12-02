import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { SampleDatabase } from "@/db/database";
import { type SamplePayment, sampleWebhookEvents, type SampleRequest } from "@/db/schema";

import { makeTestDb } from "../../test/sample-db";
import { minutesAfter, NOW, sampleValues } from "../../test/sample-fixtures";
import { BiteshipService, type IBiteshipOrder } from "./biteship.service";
import { MidtransService } from "./midtrans.service";
import { SampleNotifier } from "./sample-notifier.service";
import { SamplePaymentService } from "./sample-payment.service";
import { SampleRequestService } from "./sample-request.service";
import { SampleShipmentService } from "./sample-shipment.service";
import { WebhookHandlers } from "./webhook-handlers.service";
import { type IXenditSession, XenditService } from "./xendit.service";

const SERVER_KEY = "SB-Mid-server-TEST";

let db: SampleDatabase;
let close: () => Promise<void>;
let request: SampleRequest;

beforeEach(async () => {
  process.env.SAMPLE_ORIGIN_CONTACT_NAME = "WITHIN";
  process.env.SAMPLE_ORIGIN_CONTACT_PHONE = "+628111111111";
  process.env.SAMPLE_ORIGIN_ADDRESS = "BSD office";
  process.env.SAMPLE_ORIGIN_AREA_ID = "origin-area";
  process.env.SAMPLE_ORIGIN_POSTAL_CODE = "15345";
  const handle = await makeTestDb();
  db = handle.db;
  close = () => handle.pg.close();
  const result = await SampleRequestService.claim(db, "b01", sampleValues(), NOW);
  if (result.kind !== "claimed") throw new Error(result.kind);
  request = result.request;
  vi.spyOn(MidtransService, "createSnapTransaction").mockResolvedValue({ token: "t", redirectUrl: "https://r" });
  vi.spyOn(SampleNotifier, "sendPaid").mockResolvedValue(true);
  vi.spyOn(SampleNotifier, "sendShipped").mockResolvedValue(true);
  vi.spyOn(SampleNotifier, "sendDelivered").mockResolvedValue(true);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await close();
});

function signed(orderId: string, status = "settlement") {
  const base = { order_id: orderId, status_code: "200", gross_amount: "10000.00", transaction_status: status };
  return {
    ...base,
    signature_key: MidtransService.computeSignature(base.order_id, base.status_code, base.gross_amount, SERVER_KEY),
  };
}

async function openAttempt() {
  const batch = await SampleRequestService.getOpenBatch(db);
  if (batch === null) throw new Error("no batch");
  const attempt = await SamplePaymentService.createAttempt(db, request, batch, NOW, "https://f", "midtrans");
  if (attempt === null) throw new Error("no attempt");
  return attempt;
}

describe("WebhookHandlers.handleMidtrans", () => {
  test("a bad signature is stored with an error and changes nothing", async () => {
    const attempt = await openAttempt();

    const result = await WebhookHandlers.handleMidtrans(db, { ...signed(attempt.midtransOrderId), signature_key: "bad" }, SERVER_KEY, NOW);

    expect(result.status).toBe(200);
    expect(await db.select().from(sampleWebhookEvents)).toHaveLength(0);
    expect((await SampleRequestService.findById(db, request.id))?.status).toBe("pending_payment");
  });

  test("a settlement pays and sends the paid email once across replays", async () => {
    const attempt = await openAttempt();

    await WebhookHandlers.handleMidtrans(db, signed(attempt.midtransOrderId), SERVER_KEY, minutesAfter(1));
    await WebhookHandlers.handleMidtrans(db, signed(attempt.midtransOrderId), SERVER_KEY, minutesAfter(2));

    expect((await SampleRequestService.findById(db, request.id))?.status).toBe("paid");
    expect(SampleNotifier.sendPaid).toHaveBeenCalledTimes(1);
    expect(await db.select().from(sampleWebhookEvents)).toHaveLength(2);
  });

  test("an unparseable body is answered 200 and not stored", async () => {
    expect((await WebhookHandlers.handleMidtrans(db, { nope: true }, SERVER_KEY, NOW)).status).toBe(200);
    expect(await db.select().from(sampleWebhookEvents)).toHaveLength(0);
  });

  test("a processing failure is answered 500, and the retry pays the request", async () => {
    const attempt = await SamplePaymentService.createAttempt(db, request, { id: "b01", paymentWindowMinutes: 1440 } as never, NOW, "https://f", "midtrans");
    if (attempt === null) throw new Error("no attempt");
    vi.spyOn(SamplePaymentService, "applyNotification").mockRejectedValueOnce(new Error("database blip"));

    expect((await WebhookHandlers.handleMidtrans(db, signed(attempt.midtransOrderId), SERVER_KEY, minutesAfter(1))).status).toBe(500);
    expect((await SampleRequestService.findById(db, request.id))?.status).toBe("pending_payment");

    expect((await WebhookHandlers.handleMidtrans(db, signed(attempt.midtransOrderId), SERVER_KEY, minutesAfter(2))).status).toBe(200);
    expect((await SampleRequestService.findById(db, request.id))?.status).toBe("paid");
  });

  test("a failed paid email is left for the cron to retry, once", async () => {
    const attempt = await SamplePaymentService.createAttempt(db, request, { id: "b01", paymentWindowMinutes: 1440 } as never, NOW, "https://f", "midtrans");
    if (attempt === null) throw new Error("no attempt");
    vi.mocked(SampleNotifier.sendPaid).mockResolvedValueOnce(false);

    await WebhookHandlers.handleMidtrans(db, signed(attempt.midtransOrderId), SERVER_KEY, minutesAfter(1));

    expect((await SampleRequestService.duePaidEmails(db)).map((row) => row.id)).toEqual([request.id]);
    expect(await SampleRequestService.claimPaidEmail(db, request.id, minutesAfter(2))).toBe(true);
    expect(await SampleRequestService.duePaidEmails(db)).toHaveLength(0);
  });
});

describe("WebhookHandlers.handleXendit", () => {
  const TOKEN = "xendit-callback-test";

  async function xenditAttempt() {
    vi.spyOn(XenditService, "createSession").mockResolvedValue({
      sessionId: "ps-000000000000000000000001",
      url: "https://checkout-staging.xendit.co/sessions/ps-000000000000000000000001",
    });
    const batch = await SampleRequestService.getOpenBatch(db);
    if (batch === null) throw new Error("no batch");
    const attempt = await SamplePaymentService.createAttempt(db, request, batch, NOW, "https://f", "xendit");
    if (attempt === null) throw new Error("no attempt");
    return attempt;
  }

  function delivery(attempt: SamplePayment, event = "payment_session.completed") {
    return {
      event,
      business_id: "661f87c614802d6c402cd82d",
      created: "2026-10-27T03:05:00Z",
      data: { payment_session_id: attempt.xenditSessionId, reference_id: attempt.midtransOrderId, status: "COMPLETED" },
    };
  }

  /** What Xendit would answer when the handler re-fetches the session. */
  function fetchAs(attempt: SamplePayment, status: string) {
    return vi.fn(async (): Promise<IXenditSession | null> => ({
      sessionId: attempt.xenditSessionId ?? "",
      referenceId: attempt.midtransOrderId,
      status,
      url: attempt.snapRedirectUrl,
      paymentId: status === "COMPLETED" ? "py-1" : null,
    }));
  }

  test("a missing, empty or wrong token is answered 401 and nothing is stored", async () => {
    const attempt = await xenditAttempt();
    const fetchSession = fetchAs(attempt, "COMPLETED");

    expect((await WebhookHandlers.handleXendit(db, delivery(attempt), null, TOKEN, NOW, fetchSession)).status).toBe(401);
    expect((await WebhookHandlers.handleXendit(db, delivery(attempt), "", "", NOW, fetchSession)).status).toBe(401);
    expect((await WebhookHandlers.handleXendit(db, delivery(attempt), "wrong", TOKEN, NOW, fetchSession)).status).toBe(401);

    expect(await db.select().from(sampleWebhookEvents)).toHaveLength(0);
    expect(fetchSession).not.toHaveBeenCalled();
    expect((await SampleRequestService.findById(db, request.id))?.status).toBe("pending_payment");
  });

  test("a completed session pays and sends the paid email once across deliveries", async () => {
    const attempt = await xenditAttempt();
    const fetchSession = fetchAs(attempt, "COMPLETED");

    await WebhookHandlers.handleXendit(db, delivery(attempt), TOKEN, TOKEN, minutesAfter(1), fetchSession);
    const replay = await WebhookHandlers.handleXendit(db, delivery(attempt), TOKEN, TOKEN, minutesAfter(2), fetchSession);

    expect(replay.status).toBe(200);
    expect((await SampleRequestService.findById(db, request.id))?.status).toBe("paid");
    expect(SampleNotifier.sendPaid).toHaveBeenCalledTimes(1);
    const events = await db.select().from(sampleWebhookEvents);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ provider: "xendit", externalRef: attempt.midtransOrderId, error: null });
  });

  test("the status Xendit reports wins over the body", async () => {
    const attempt = await xenditAttempt();

    const result = await WebhookHandlers.handleXendit(db, delivery(attempt), TOKEN, TOKEN, minutesAfter(1), fetchAs(attempt, "ACTIVE"));

    expect(result.status).toBe(200);
    expect((await SampleRequestService.findById(db, request.id))?.status).toBe("pending_payment");
  });

  test("an expired session ends the attempt", async () => {
    const attempt = await xenditAttempt();

    await WebhookHandlers.handleXendit(db, delivery(attempt, "payment_session.expired"), TOKEN, TOKEN, minutesAfter(1), fetchAs(attempt, "EXPIRED"));

    expect((await SamplePaymentService.latestForRequest(db, request.id))?.status).toBe("expire");
  });

  test("a failed fetch is answered 500, and the retry pays the request", async () => {
    const attempt = await xenditAttempt();

    const failed = await WebhookHandlers.handleXendit(db, delivery(attempt), TOKEN, TOKEN, minutesAfter(1), vi.fn(async () => null));
    const retried = await WebhookHandlers.handleXendit(db, delivery(attempt), TOKEN, TOKEN, minutesAfter(2), fetchAs(attempt, "COMPLETED"));

    expect(failed.status).toBe(500);
    expect(retried.status).toBe(200);
    expect((await SampleRequestService.findById(db, request.id))?.status).toBe("paid");
    const errors = (await db.select().from(sampleWebhookEvents)).map((event) => event.error);
    expect(errors).toContain("session fetch failed");
  });

  test("an unknown session is stored and answered 200", async () => {
    const attempt = await xenditAttempt();
    const stranger = { ...attempt, xenditSessionId: "ps-999999999999999999999999" };

    const result = await WebhookHandlers.handleXendit(db, delivery(stranger), TOKEN, TOKEN, NOW, fetchAs(stranger, "COMPLETED"));

    expect(result.status).toBe(200);
    expect((await db.select().from(sampleWebhookEvents))[0]?.error).toBe("unknown order id");
    expect((await SampleRequestService.findById(db, request.id))?.status).toBe("pending_payment");
  });

  test("other events are stored and ignored", async () => {
    const attempt = await xenditAttempt();
    const fetchSession = fetchAs(attempt, "COMPLETED");

    const result = await WebhookHandlers.handleXendit(db, delivery(attempt, "payment.capture"), TOKEN, TOKEN, NOW, fetchSession);

    expect(result.status).toBe(200);
    expect((await db.select().from(sampleWebhookEvents))[0]?.error).toBe("ignored event");
    expect(fetchSession).not.toHaveBeenCalled();
  });
});

describe("WebhookHandlers.handleBiteship", () => {
  function order(status: string): IBiteshipOrder {
    return { id: "order-1", status, trackingId: "t", waybillId: "JNE1", trackingLink: "https://t", price: 10000, history: [] };
  }

  async function shipped() {
    await SampleRequestService.markPaid(db, request.id, NOW);
    vi.spyOn(BiteshipService, "createOrder").mockResolvedValue({ ok: true, order: order("confirmed") });
    await SampleShipmentService.bookRun(db, { requestIds: [request.id], deliveryType: "now", deliveryDate: null, deliveryTime: null }, NOW);
  }

  test("an unknown order id is stored and answered 200", async () => {
    const fetchOrder = vi.fn();

    const result = await WebhookHandlers.handleBiteship(db, { event: "order.status", order_id: "nope", status: "picked" }, NOW, fetchOrder);

    expect(result.status).toBe(200);
    expect(fetchOrder).not.toHaveBeenCalled();
    expect(await db.select().from(sampleWebhookEvents)).toHaveLength(1);
  });

  test("picked sends the shipped email once across replays", async () => {
    await shipped();
    const fetchOrder = vi.fn().mockResolvedValue(order("picked"));
    const body = { event: "order.status", order_id: "order-1", status: "picked" };

    await WebhookHandlers.handleBiteship(db, body, minutesAfter(10), fetchOrder);
    await WebhookHandlers.handleBiteship(db, body, minutesAfter(11), fetchOrder);

    expect(SampleNotifier.sendShipped).toHaveBeenCalledTimes(1);
    expect((await SampleRequestService.findById(db, request.id))?.status).toBe("shipped");
  });

  test("delivered sends the delivered email", async () => {
    await shipped();
    const fetchOrder = vi.fn().mockResolvedValue(order("delivered"));

    await WebhookHandlers.handleBiteship(db, { event: "order.status", order_id: "order-1", status: "delivered" }, minutesAfter(10), fetchOrder);

    expect(SampleNotifier.sendDelivered).toHaveBeenCalledTimes(1);
    expect((await SampleRequestService.findById(db, request.id))?.status).toBe("delivered");
  });
});
