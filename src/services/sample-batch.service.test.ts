import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import type { SampleDatabase } from "@/db/database";
import { sampleBatches, sampleRequests } from "@/db/schema";

import { makeTestDb } from "../../test/sample-db";
import { minutesAfter, NOW, sampleValues } from "../../test/sample-fixtures";
import { SampleBatchService } from "./sample-batch.service";
import { SampleFeedbackService } from "./sample-feedback.service";
import { SampleRequestService } from "./sample-request.service";

let db: SampleDatabase;
let close: () => Promise<void>;

beforeEach(async () => {
  const handle = await makeTestDb();
  db = handle.db;
  close = () => handle.pg.close();
});

afterEach(async () => {
  await close();
});

/** Creates the next batch the way a founder must: with nothing open. Whatever was open is reopened after, by direct write since Closed is final. */
async function makeBatch(capacity = 50) {
  const open = await SampleRequestService.getOpenBatch(db);
  if (open !== null) await SampleBatchService.setPhase(db, open.id, "closed");
  const result = await SampleBatchService.create(db, capacity, NOW);
  if (open !== null) await db.update(sampleBatches).set({ phase: "open" }).where(eq(sampleBatches.id, open.id));
  if (!result.ok) throw new Error(result.message);
  return result.batch;
}

describe("SampleBatchService.nextName", () => {
  test("follows Batch 01 with Batch 02", async () => {
    expect(await SampleBatchService.nextName(db)).toEqual({ id: "b02", label: "Batch 02" });
  });

  test("counts past nine and past ninety-nine", async () => {
    for (let n = 2; n <= 9; n += 1) await makeBatch();
    expect(await SampleBatchService.nextName(db)).toEqual({ id: "b10", label: "Batch 10" });

    await db.insert(sampleBatches).values({ id: "b99", label: "Batch 99", capacity: 10 });
    expect(await SampleBatchService.nextName(db)).toEqual({ id: "b100", label: "Batch 100" });
  });
});

describe("SampleBatchService.create", () => {
  test("creates the next batch as coming soon with the newest batch's payment window", async () => {
    await db.update(sampleBatches).set({ paymentWindowMinutes: 720, phase: "closed" }).where(eq(sampleBatches.id, "b01"));

    const result = await SampleBatchService.create(db, 150, NOW);

    expect(result.ok && result.batch).toMatchObject({
      id: "b02",
      label: "Batch 02",
      capacity: 150,
      phase: "upcoming",
      paymentWindowMinutes: 720,
    });
  });

  test.each([0, 10_001, 1.5, Number.NaN])("refuses capacity %s", async (capacity) => {
    await SampleBatchService.setPhase(db, "b01", "closed");

    expect(await SampleBatchService.create(db, capacity, NOW)).toEqual({ ok: false, message: "Capacity must be a whole number from 1 to 10000." });
    expect(await db.select().from(sampleBatches)).toHaveLength(1);
  });
});

describe("SampleBatchService.create while a batch is open", () => {
  test("is refused, naming the open batch", async () => {
    expect(await SampleBatchService.create(db, 150, NOW)).toEqual({ ok: false, message: "Close Batch 01 before creating the next batch." });
    expect(await db.select().from(sampleBatches)).toHaveLength(1);
  });

  test("is allowed once the open batch is closed or set to coming soon", async () => {
    await SampleBatchService.setPhase(db, "b01", "upcoming");

    expect((await SampleBatchService.create(db, 150, NOW)).ok).toBe(true);
  });
});

describe("SampleBatchService.setPhase", () => {
  test.each(["open", "upcoming"] as const)("keeps a closed batch closed instead of moving it to %s", async (phase) => {
    await SampleBatchService.setPhase(db, "b01", "closed");

    expect(await SampleBatchService.setPhase(db, "b01", phase)).toEqual({ ok: false, message: "Batch 01 is closed. Closed is final." });
    expect((await SampleBatchService.findById(db, "b01"))?.phase).toBe("closed");
  });

  test("refuses a second open batch, naming the open one", async () => {
    await makeBatch();

    expect(await SampleBatchService.setPhase(db, "b02", "open")).toEqual({ ok: false, message: "Close Batch 01 first." });
    expect((await SampleBatchService.findById(db, "b02"))?.phase).toBe("upcoming");
  });

  test("opens a batch once the other is closed", async () => {
    await makeBatch();
    expect(await SampleBatchService.setPhase(db, "b01", "closed")).toEqual({ ok: true });

    expect(await SampleBatchService.setPhase(db, "b02", "open")).toEqual({ ok: true });
    expect((await SampleBatchService.findById(db, "b02"))?.phase).toBe("open");
  });

  test("two batches opened at the same moment leave exactly one open", async () => {
    await makeBatch();
    await makeBatch();
    await SampleBatchService.setPhase(db, "b01", "closed");

    const results = await Promise.all([SampleBatchService.setPhase(db, "b02", "open"), SampleBatchService.setPhase(db, "b03", "open")]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect((await db.select().from(sampleBatches)).filter((batch) => batch.phase === "open")).toHaveLength(1);
  });

  test("the database itself refuses a second open batch", async () => {
    await makeBatch();

    await expect(db.update(sampleBatches).set({ phase: "open" }).where(eq(sampleBatches.id, "b02"))).rejects.toThrow();
  });

  test("an unknown batch is refused", async () => {
    expect(await SampleBatchService.setPhase(db, "b77", "closed")).toEqual({ ok: false, message: "That batch doesn't exist." });
  });
});

describe("SampleBatchService.setCapacity", () => {
  test("changes capacity within bounds, even below the claimed count", async () => {
    expect(await SampleBatchService.setCapacity(db, "b01", 5)).toEqual({ ok: true });
    expect(await SampleBatchService.setCapacity(db, "b01", 0)).toEqual({ ok: false, message: "Capacity must be a whole number from 1 to 10000." });
    expect((await SampleBatchService.findById(db, "b01"))?.capacity).toBe(5);
  });

  test("refuses a closed batch and leaves its capacity alone", async () => {
    await SampleBatchService.setPhase(db, "b01", "closed");

    expect(await SampleBatchService.setCapacity(db, "b01", 5)).toEqual({ ok: false, message: "Batch 01 is closed. Its capacity can't change." });
    expect((await SampleBatchService.findById(db, "b01"))?.capacity).not.toBe(5);
  });
});

describe("SampleBatchService.setPaymentWindow", () => {
  const RANGE = "Hold must be a whole number of minutes from 15 to 1440.";

  test("saves minutes within bounds", async () => {
    expect(await SampleBatchService.setPaymentWindow(db, "b01", 60)).toEqual({ ok: true });
    expect((await SampleBatchService.findById(db, "b01"))?.paymentWindowMinutes).toBe(60);
    expect(await SampleBatchService.setPaymentWindow(db, "b01", 15)).toEqual({ ok: true });
    expect(await SampleBatchService.setPaymentWindow(db, "b01", 1440)).toEqual({ ok: true });
  });

  test("refuses values outside 15 to 1440, fractions and non-numbers", async () => {
    for (const minutes of [14, 1441, 60.5, 0, Number.NaN]) {
      expect(await SampleBatchService.setPaymentWindow(db, "b01", minutes)).toEqual({ ok: false, message: RANGE });
    }
    expect((await SampleBatchService.findById(db, "b01"))?.paymentWindowMinutes).toBe(1440);
  });

  test("refuses a closed batch and an unknown one", async () => {
    await SampleBatchService.setPhase(db, "b01", "closed");

    expect(await SampleBatchService.setPaymentWindow(db, "b01", 60)).toEqual({ ok: false, message: "Batch 01 is closed. Its hold can't change." });
    expect((await SampleBatchService.findById(db, "b01"))?.paymentWindowMinutes).toBe(1440);
    expect(await SampleBatchService.setPaymentWindow(db, "b99", 60)).toEqual({ ok: false, message: "That batch no longer exists." });
  });

  test("keeps existing holds and gives the next claim the new window", async () => {
    const first = await SampleRequestService.claim(db, "b01", sampleValues({ email: "first@example.com" }), NOW);
    await SampleBatchService.setPaymentWindow(db, "b01", 60);
    const second = await SampleRequestService.claim(db, "b01", sampleValues({ email: "second@example.com" }), NOW);
    if (first.kind !== "claimed" || second.kind !== "claimed") throw new Error(`${first.kind} ${second.kind}`);

    expect((await SampleRequestService.findById(db, first.request.id))?.expiresAt).toEqual(minutesAfter(1440));
    expect(second.request.expiresAt).toEqual(minutesAfter(60));
  });
});

describe("SampleBatchService.forSamplePage", () => {
  test("prefers the open batch", async () => {
    await makeBatch();

    expect((await SampleBatchService.forSamplePage(db))?.id).toBe("b01");
  });

  test("with none open, shows the newest coming-soon batch", async () => {
    await makeBatch();
    await makeBatch();
    await SampleBatchService.setPhase(db, "b01", "closed");

    expect((await SampleBatchService.forSamplePage(db))?.id).toBe("b03");
  });

  test("with everything closed, shows the newest batch", async () => {
    await makeBatch();
    await SampleBatchService.setPhase(db, "b01", "closed");
    await SampleBatchService.setPhase(db, "b02", "closed");

    expect((await SampleBatchService.forSamplePage(db))?.id).toBe("b02");
  });
});

describe("SampleBatchService.list", () => {
  test("lists newest first with counts", async () => {
    const claim = await SampleRequestService.claim(db, "b01", sampleValues(), NOW);
    if (claim.kind !== "claimed") throw new Error(claim.kind);
    await SampleRequestService.markPaid(db, claim.request.id, NOW);
    await makeBatch(150);

    const summaries = await SampleBatchService.list(db, NOW);

    expect(summaries.map((summary) => summary.batch.id)).toEqual(["b02", "b01"]);
    expect(summaries[1]).toMatchObject({ requests: 1, claimed: 1, paid: 1, shipped: 0, delivered: 0, feedback: 0 });
    expect(summaries[0]).toMatchObject({ requests: 0, claimed: 0, paid: 0 });
  });
});

describe("SampleBatchService.remove", () => {
  test("removes an empty batch, and its number is used again", async () => {
    await makeBatch();

    expect(await SampleBatchService.remove(db, "b02")).toEqual({ ok: true });
    expect(await SampleBatchService.findById(db, "b02")).toBeNull();
    expect((await SampleBatchService.nextName(db)).id).toBe("b02");
  });

  test("refuses a batch that has any request, even an expired one", async () => {
    await SampleRequestService.claim(db, "b01", sampleValues(), NOW);
    await SampleBatchService.setPhase(db, "b01", "closed");

    expect(await SampleBatchService.remove(db, "b01")).toEqual({ ok: false, message: "Batch 01 has requests, so it stays. Close it instead." });
    expect(await SampleBatchService.findById(db, "b01")).not.toBeNull();
  });

  test("refuses the open batch", async () => {
    expect(await SampleBatchService.remove(db, "b01")).toEqual({ ok: false, message: "Batch 01 is open. Close it or set it to Coming soon first." });
  });

  test("reports a batch that doesn't exist", async () => {
    expect(await SampleBatchService.remove(db, "b77")).toEqual({ ok: false, message: "That batch doesn't exist." });
  });
});

describe("SampleBatchService.list with test orders", () => {
  test("leaves test requests out of every count", async () => {
    const real = await SampleRequestService.claim(db, "b01", sampleValues({ email: "real@example.com" }), NOW);
    if (real.kind !== "claimed") throw new Error(real.kind);
    await SampleRequestService.markPaid(db, real.request.id, NOW);
    const claim = await SampleRequestService.claim(db, "b01", sampleValues(), NOW, { isTest: true });
    if (claim.kind !== "claimed") throw new Error(claim.kind);
    await SampleRequestService.markPaid(db, claim.request.id, NOW);
    await SampleFeedbackService.saveReview(db, claim.request.id, { rating: 4, review: "Fine", shareConsent: "yes" as const }, "test@example.com", NOW);

    const [summary] = await SampleBatchService.list(db, NOW);

    expect(summary).toMatchObject({ requests: 1, claimed: 1, paid: 1, shipped: 0, delivered: 0, feedback: 0 });
  });
});

describe("SampleBatchService.list with bank transfers", () => {
  test("list counts transfers waiting for confirmation", async () => {
    const claim = await SampleRequestService.claim(db, "b01", sampleValues(), NOW);
    if (claim.kind !== "claimed") throw new Error(claim.kind);
    await SampleRequestService.setStatus(db, claim.request.id, "awaiting_confirmation");

    const [summary] = await SampleBatchService.list(db, NOW);

    expect(summary).toMatchObject({ toConfirm: 1, claimed: 1, paid: 0 });
  });
});

describe("SampleBatchService.setPaymentMethod", () => {
  const READY = { bankName: "CIMB Niaga", accountHolder: "DAYA RAGA INDONESIA", accountNumber: "800207642000", whatsappNumber: "081234567890" };

  async function claimFor(email: string, options: { isTest?: boolean } = {}) {
    const result = await SampleRequestService.claim(db, "b01", sampleValues({ email }), NOW, options);
    if (result.kind !== "claimed") throw new Error(`expected claimed, got ${result.kind}`);
    return result.request;
  }

  async function methodOf(batchId: string) {
    return (await SampleBatchService.findById(db, batchId))?.paymentMethod;
  }

  test("switches an empty batch to bank transfer", async () => {
    expect(await SampleBatchService.setPaymentMethod(db, "b01", "bank_transfer", NOW, READY)).toEqual({ ok: true });
    expect(await methodOf("b01")).toBe("bank_transfer");
  });

  test("switches an empty batch to Xendit when the keys are set", async () => {
    expect(await SampleBatchService.setPaymentMethod(db, "b01", "xendit", NOW, READY, true)).toEqual({ ok: true });
    expect(await methodOf("b01")).toBe("xendit");
  });

  test("refuses Xendit while this deployment has no Xendit keys", async () => {
    expect(await SampleBatchService.setPaymentMethod(db, "b01", "xendit", NOW, READY, false)).toEqual({
      ok: false,
      message: "Xendit keys are missing in this deployment.",
    });
    expect(await methodOf("b01")).toBe("midtrans");
  });

  test("refuses Xendit while a hold is live, keys or not", async () => {
    await claimFor("live@example.com");

    expect(await SampleBatchService.setPaymentMethod(db, "b01", "xendit", NOW, READY, true)).toEqual({
      ok: false,
      message: "Batch 01 has unpaid requests. Switch once they are paid, confirmed or lapsed.",
    });
  });

  test("switching away from Xendit needs no Xendit keys", async () => {
    await SampleBatchService.setPaymentMethod(db, "b01", "xendit", NOW, READY, true);

    expect(await SampleBatchService.setPaymentMethod(db, "b01", "midtrans", NOW, READY, false)).toEqual({ ok: true });
    expect(await methodOf("b01")).toBe("midtrans");
  });

  test("refuses bank transfer while the WhatsApp number is missing", async () => {
    expect(await SampleBatchService.setPaymentMethod(db, "b01", "bank_transfer", NOW, { ...READY, whatsappNumber: "" })).toEqual({
      ok: false,
      message: "Bank details or the WhatsApp number for proofs are missing.",
    });
    expect(await methodOf("b01")).toBe("midtrans");
  });

  test("refuses while a hold is live", async () => {
    await claimFor("live@example.com");

    expect(await SampleBatchService.setPaymentMethod(db, "b01", "bank_transfer", NOW, READY)).toEqual({
      ok: false,
      message: "Batch 01 has unpaid requests. Switch once they are paid, confirmed or lapsed.",
    });
    expect(await methodOf("b01")).toBe("midtrans");
  });

  test("refuses while a test order's hold is live", async () => {
    await claimFor("founder@example.com", { isTest: true });

    expect((await SampleBatchService.setPaymentMethod(db, "b01", "bank_transfer", NOW, READY)).ok).toBe(false);
  });

  test("refuses while a transfer awaits confirmation, however old its hold", async () => {
    const request = await claimFor("waiting@example.com");
    await SampleRequestService.setStatus(db, request.id, "awaiting_confirmation");
    await db.update(sampleRequests).set({ expiresAt: minutesAfter(-1) }).where(eq(sampleRequests.id, request.id));

    expect((await SampleBatchService.setPaymentMethod(db, "b01", "bank_transfer", NOW, READY)).ok).toBe(false);
    expect((await SampleRequestService.findById(db, request.id))?.status).toBe("awaiting_confirmation");
  });

  test("allows a switch once the only hold has lapsed", async () => {
    const request = await claimFor("lapsed@example.com");
    await db.update(sampleRequests).set({ expiresAt: minutesAfter(-1) }).where(eq(sampleRequests.id, request.id));

    expect(await SampleBatchService.setPaymentMethod(db, "b01", "bank_transfer", NOW, READY)).toEqual({ ok: true });
    expect((await SampleRequestService.findById(db, request.id))?.status).toBe("expired");
  });

  test("allows a switch with paid, cancelled and expired rows", async () => {
    const paid = await claimFor("paid@example.com");
    const cancelled = await claimFor("cancelled@example.com");
    const expired = await claimFor("expired@example.com");
    await SampleRequestService.markPaid(db, paid.id, NOW);
    await SampleRequestService.setStatus(db, cancelled.id, "cancelled");
    await SampleRequestService.setStatus(db, expired.id, "expired");

    expect(await SampleBatchService.setPaymentMethod(db, "b01", "bank_transfer", NOW, READY)).toEqual({ ok: true });
  });

  test("refuses a closed batch", async () => {
    await SampleBatchService.setPhase(db, "b01", "closed");

    expect(await SampleBatchService.setPaymentMethod(db, "b01", "bank_transfer", NOW, READY)).toEqual({
      ok: false,
      message: "Batch 01 is closed. Closed is final.",
    });
  });

  test("reports a batch that doesn't exist", async () => {
    expect(await SampleBatchService.setPaymentMethod(db, "b77", "bank_transfer", NOW, READY)).toEqual({
      ok: false,
      message: "That batch doesn't exist.",
    });
  });
});
