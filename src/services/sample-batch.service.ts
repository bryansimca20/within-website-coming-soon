import "server-only";

import { and, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";

import { type IBankTransferDetails, isBankTransferReady, readBankTransferDetails } from "@/app/utils/bank-transfer";
import type { SampleDatabase } from "@/db/database";
import {
  type SampleBatch,
  type SampleBatchPhase,
  sampleBatches,
  sampleFeedback,
  type SamplePaymentMethod,
  type SampleRequestStatus,
  sampleRequests,
} from "@/db/schema";

import { SampleRequestService } from "./sample-request.service";
import { XenditService } from "./xendit.service";

/** One batch with the counts the Batches page shows. */
export interface IBatchSummary {
  batch: SampleBatch;
  /** Every request ever made in the batch, expired and cancelled included. Zero means it can be removed. */
  requests: number;
  claimed: number;
  /** Reported bank transfers a founder has not confirmed or rejected yet. */
  toConfirm: number;
  paid: number;
  shipped: number;
  delivered: number;
  feedback: number;
}

/** Outcome of creating the next batch. */
export type CreateBatchResult = { ok: true; batch: SampleBatch } | { ok: false; message: string };

/** Outcome of changing a batch's capacity. */
export type SetCapacityResult = { ok: true } | { ok: false; message: string };

/** Outcome of removing a batch. */
export type RemoveBatchResult = { ok: true } | { ok: false; message: string };

/** Outcome of changing a batch's phase. */
export type SetPhaseResult = { ok: true } | { ok: false; message: string };

/** Outcome of changing how a batch's new requests pay. */
export type SetPaymentMethodResult = { ok: true } | { ok: false; message: string };

/** Requests still waiting on a payment decision: a method switch is refused while any exist. */
const UNPAID_LIVE_STATUSES: SampleRequestStatus[] = ["pending_payment", "awaiting_confirmation"];

const MIN_CAPACITY = 1;
const MAX_CAPACITY = 10_000;
/** How long a new request may hold a box unpaid, in minutes. `AdminBatchSettings` repeats the range on its input. */
const MIN_PAYMENT_WINDOW_MINUTES = 15;
const MAX_PAYMENT_WINDOW_MINUTES = 1440;
const UNIQUE_VIOLATION = "23505";

/** Batch numbers come from ids: `b02` is 2, `b100` is 100. */
function batchNumber(id: string): number {
  const match = /^b(\d+)$/.exec(id);

  return match === null ? 0 : Number(match[1]);
}

function isValidCapacity(capacity: number): boolean {
  return Number.isInteger(capacity) && capacity >= MIN_CAPACITY && capacity <= MAX_CAPACITY;
}

function newestFirst(batches: SampleBatch[]): SampleBatch[] {
  return [...batches].sort((a, b) => batchNumber(b.id) - batchNumber(a.id));
}

function isUniqueViolation(error: unknown): boolean {
  const cause = error instanceof Error && "cause" in error ? (error.cause as { code?: string } | undefined) : undefined;
  const direct = (error as { code?: string } | null)?.code;

  return direct === UNIQUE_VIOLATION || cause?.code === UNIQUE_VIOLATION;
}

/** Numbered sample batches: listing, creating the next one, and the one-open-at-a-time rule. */
export class SampleBatchService {
  static async findById(db: SampleDatabase, id: string): Promise<SampleBatch | null> {
    const [batch] = await db.select().from(sampleBatches).where(eq(sampleBatches.id, id)).limit(1);

    return batch ?? null;
  }

  /** The highest-numbered batch. */
  static async newest(db: SampleDatabase): Promise<SampleBatch | null> {
    return newestFirst(await db.select().from(sampleBatches))[0] ?? null;
  }

  /** The next name in sequence: `Batch 02` / `b02`, past 99 `Batch 100` / `b100`. */
  static async nextName(db: SampleDatabase): Promise<{ id: string; label: string }> {
    const ids = await db.select({ id: sampleBatches.id }).from(sampleBatches);
    const next = Math.max(0, ...ids.map((row) => batchNumber(row.id))) + 1;
    const padded = String(next).padStart(2, "0");

    return { id: `b${padded}`, label: `Batch ${padded}` };
  }

  /**
   * Creates the next batch as coming soon. Refused while any batch is open, so a founder finishes one
   * round before starting the next, and refused for a capacity outside 1 to 10 000.
   */
  static async create(db: SampleDatabase, capacity: number, now: Date): Promise<CreateBatchResult> {
    if (!isValidCapacity(capacity)) {
      return { ok: false, message: "Capacity must be a whole number from 1 to 10000." };
    }
    const open = await SampleRequestService.getOpenBatch(db);
    if (open !== null) {
      return { ok: false, message: `Close ${open.label} before creating the next batch.` };
    }
    const { id, label } = await SampleBatchService.nextName(db);
    const newest = await SampleBatchService.newest(db);
    const [batch] = await db
      .insert(sampleBatches)
      .values({ id, label, capacity, phase: "upcoming", paymentWindowMinutes: newest?.paymentWindowMinutes ?? 1440, createdAt: now })
      .returning();

    return batch === undefined ? { ok: false, message: "The batch could not be created." } : { ok: true, batch };
  }

  /** Sets what /sample shows for a batch. Opening is refused while another batch is open. */
  static async setPhase(db: SampleDatabase, batchId: string, phase: SampleBatchPhase): Promise<SetPhaseResult> {
    try {
      return await db.transaction(async (tx) => {
        const [batch] = await tx.select().from(sampleBatches).where(eq(sampleBatches.id, batchId)).for("update");
        if (batch === undefined) {
          return { ok: false, message: "That batch doesn't exist." };
        }
        if (batch.phase === "closed" && phase !== "closed") {
          return { ok: false, message: `${batch.label} is closed. Closed is final.` };
        }
        if (phase === "open") {
          const [other] = await tx
            .select()
            .from(sampleBatches)
            .where(and(eq(sampleBatches.phase, "open"), ne(sampleBatches.id, batchId)))
            .for("update");
          if (other !== undefined) {
            return { ok: false, message: `Close ${other.label} first.` };
          }
        }
        await tx.update(sampleBatches).set({ phase }).where(eq(sampleBatches.id, batchId));
        return { ok: true };
      });
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      // Another batch was opened between our check and our write; the index kept it to one.
      const open = await SampleRequestService.getOpenBatch(db);
      return { ok: false, message: `Close ${open?.label ?? "the open batch"} first.` };
    }
  }

  /**
   * Sets how a batch's new claims pay. Refused for a closed batch, while any request in it (test rows included)
   * still holds a box unpaid, for bank transfer until the bank details and WhatsApp number are filled in, and
   * for Xendit until this deployment has its keys.
   */
  static async setPaymentMethod(
    db: SampleDatabase,
    batchId: string,
    method: SamplePaymentMethod,
    now: Date,
    details: IBankTransferDetails = readBankTransferDetails(),
    xenditReady: boolean = XenditService.isConfigured()
  ): Promise<SetPaymentMethodResult> {
    return db.transaction(async (tx) => {
      // Same row lock a claim takes, so no hold can land between the unpaid check and the write.
      const [batch] = await tx.select().from(sampleBatches).where(eq(sampleBatches.id, batchId)).for("update");
      if (batch === undefined) {
        return { ok: false, message: "That batch doesn't exist." };
      }
      if (batch.phase === "closed") {
        return { ok: false, message: `${batch.label} is closed. Closed is final.` };
      }
      if (batch.paymentMethod === method) {
        return { ok: true };
      }
      await SampleRequestService.expireLapsedHolds(tx, batchId, now);
      const [unpaid] = await tx
        .select({ id: sampleRequests.id })
        .from(sampleRequests)
        .where(and(eq(sampleRequests.batchId, batchId), inArray(sampleRequests.status, UNPAID_LIVE_STATUSES)))
        .limit(1);
      if (unpaid !== undefined) {
        return { ok: false, message: `${batch.label} has unpaid requests. Switch once they are paid, confirmed or lapsed.` };
      }
      if (method === "bank_transfer" && !isBankTransferReady(details)) {
        return { ok: false, message: "Bank details or the WhatsApp number for proofs are missing." };
      }
      if (method === "xendit" && !xenditReady) {
        return { ok: false, message: "Xendit keys are missing in this deployment." };
      }
      await tx.update(sampleBatches).set({ paymentMethod: method }).where(eq(sampleBatches.id, batchId));
      return { ok: true };
    });
  }

  /**
   * Removes a batch created by mistake: only one with no requests at all, and never the open one. A batch
   * with requests keeps its id forever (box labels, Midtrans, Biteship, Shopify tags), so it is closed instead.
   */
  static async remove(db: SampleDatabase, batchId: string): Promise<RemoveBatchResult> {
    return db.transaction(async (tx) => {
      // Same row lock a claim takes, so no request can land between the count and the delete.
      const [batch] = await tx.select().from(sampleBatches).where(eq(sampleBatches.id, batchId)).for("update");
      if (batch === undefined) {
        return { ok: false, message: "That batch doesn't exist." };
      }
      if (batch.phase === "open") {
        return { ok: false, message: `${batch.label} is open. Close it or set it to Coming soon first.` };
      }
      const [request] = await tx.select({ id: sampleRequests.id }).from(sampleRequests).where(eq(sampleRequests.batchId, batchId)).limit(1);
      if (request !== undefined) {
        return { ok: false, message: `${batch.label} has requests, so it stays. Close it instead.` };
      }
      await tx.delete(sampleBatches).where(eq(sampleBatches.id, batchId));
      return { ok: true };
    });
  }

  /** Changes a batch's capacity, even below its claimed count. Refused once the batch is closed. */
  static async setCapacity(db: SampleDatabase, batchId: string, capacity: number): Promise<SetCapacityResult> {
    if (!isValidCapacity(capacity)) {
      return { ok: false, message: "Capacity must be a whole number from 1 to 10000." };
    }
    const rows = await db
      .update(sampleBatches)
      .set({ capacity })
      .where(and(eq(sampleBatches.id, batchId), ne(sampleBatches.phase, "closed")))
      .returning({ id: sampleBatches.id });
    if (rows.length > 0) {
      return { ok: true };
    }
    const batch = await SampleBatchService.findById(db, batchId);

    return { ok: false, message: batch === null ? "That batch no longer exists." : `${batch.label} is closed. Its capacity can't change.` };
  }

  /** Changes how long a batch's new requests hold a box unpaid. Existing holds keep their expiry. Refused once the batch is closed. */
  static async setPaymentWindow(db: SampleDatabase, batchId: string, minutes: number): Promise<SetCapacityResult> {
    if (!Number.isInteger(minutes) || minutes < MIN_PAYMENT_WINDOW_MINUTES || minutes > MAX_PAYMENT_WINDOW_MINUTES) {
      return { ok: false, message: `Hold must be a whole number of minutes from ${MIN_PAYMENT_WINDOW_MINUTES} to ${MAX_PAYMENT_WINDOW_MINUTES}.` };
    }
    const rows = await db
      .update(sampleBatches)
      .set({ paymentWindowMinutes: minutes })
      .where(and(eq(sampleBatches.id, batchId), ne(sampleBatches.phase, "closed")))
      .returning({ id: sampleBatches.id });
    if (rows.length > 0) {
      return { ok: true };
    }
    const batch = await SampleBatchService.findById(db, batchId);

    return { ok: false, message: batch === null ? "That batch no longer exists." : `${batch.label} is closed. Its hold can't change.` };
  }

  /** The batch /sample shows: the open one, else the newest coming soon, else the newest. */
  static async forSamplePage(db: SampleDatabase): Promise<SampleBatch | null> {
    const batches = newestFirst(await db.select().from(sampleBatches));

    return batches.find((batch) => batch.phase === "open") ?? batches.find((batch) => batch.phase === "upcoming") ?? batches[0] ?? null;
  }

  /** Every batch, newest first, with its counts. Lapsed holds are expired first so "claimed" is live. */
  static async list(db: SampleDatabase, now: Date): Promise<IBatchSummary[]> {
    const batches = newestFirst(await db.select().from(sampleBatches));
    const summaries: IBatchSummary[] = [];
    for (const batch of batches) {
      const claimed = await SampleRequestService.countClaimed(db, batch.id, now);
      const counts = await SampleRequestService.summary(db, batch.id);
      const [feedback] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(sampleFeedback)
        .innerJoin(sampleRequests, eq(sampleFeedback.requestId, sampleRequests.id))
        .where(and(eq(sampleRequests.batchId, batch.id), isNotNull(sampleFeedback.requestId), eq(sampleRequests.isTest, false)));
      summaries.push({
        batch,
        requests: Object.values(counts).reduce((total, count) => total + count, 0),
        claimed,
        toConfirm: counts.awaiting_confirmation,
        paid: counts.paid + counts.shipped + counts.delivered,
        shipped: counts.shipped + counts.delivered,
        delivered: counts.delivered,
        feedback: feedback?.count ?? 0,
      });
    }

    return summaries;
  }
}

