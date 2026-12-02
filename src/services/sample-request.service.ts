import "server-only";

import { and, desc, eq, ilike, inArray, isNotNull, isNull, lte, max, ne, or, type SQL, sql } from "drizzle-orm";

import type { ISampleRequestValues } from "@/app/utils/sample-request-input";
import type { ISampleSeedValues } from "@/app/utils/sample-seed-input";
import { generateAccessToken, generatePaymentCode } from "@/app/utils/token";
import type { SampleDatabase } from "@/db/database";
import {
  type SampleBatch,
  type SampleBatchPhase,
  sampleBatches,
  type SamplePaymentMethod,
  type SampleRequest,
  type SampleRequestStatus,
  sampleRequests,
} from "@/db/schema";

import { SampleBatchService } from "./sample-batch.service";

/** What a claim attempt produced. `awaiting` is the email's reported transfer, left untouched. */
export type ClaimResult =
  | { kind: "claimed"; request: SampleRequest }
  | { kind: "full" }
  | { kind: "already-requested"; request: SampleRequest }
  | { kind: "awaiting"; request: SampleRequest }
  | { kind: "closed" };

/** What a seed attempt produced. */
export type SeedResult = { kind: "seeded"; request: SampleRequest } | { kind: "already-requested"; request: SampleRequest };

/** What a settled payment did: paid the request, was a repeat, or must be refunded by a founder. */
export type SettleResult =
  | { kind: "paid"; request: SampleRequest }
  | { kind: "repeat" }
  | { kind: "refund"; request: SampleRequest };

/** The batch as a visitor reads it. */
export interface ISampleBatchShown {
  label: string;
  capacity: number;
  /** How a new request in this batch pays; the form's phone hint depends on it. */
  paymentMethod: SamplePaymentMethod;
}

/** What `/sample` shows. */
export type SamplePageState =
  | { kind: "upcoming"; batch: ISampleBatchShown }
  | { kind: "open"; batch: ISampleBatchShown; claimed: number }
  | { kind: "closed"; batch: ISampleBatchShown }
  | { kind: "none" };

/** Statuses that own a box for good: a second request from the same email is refused. */
export const ACTIVE_STATUSES: SampleRequestStatus[] = ["paid", "shipped", "delivered"];

/** Requests that hold a box without a payment yet: a live hold, or a bank transfer waiting for a founder. */
export const UNPAID_HOLDING_STATUSES: SampleRequestStatus[] = ["pending_payment", "awaiting_confirmation"];

/** Statuses that occupy a slot in the batch count: active ones, live holds, and reported transfers. */
const CLAIMING_STATUSES: SampleRequestStatus[] = [...UNPAID_HOLDING_STATUSES, ...ACTIVE_STATUSES];

const MS_PER_MINUTE = 60_000;

/** Fresh codes tried before a claim gives up; with 32^6 codes a single collision is already a one-in-a-billion event. */
const PAYMENT_CODE_ATTEMPTS = 5;

/** Requests and batches: the hold, the count, the box number, and the lifecycle writes. */
export class SampleRequestService {
  /** The one batch taking requests, or null when none is open. */
  static async getOpenBatch(db: SampleDatabase): Promise<SampleBatch | null> {
    const [batch] = await db
      .select()
      .from(sampleBatches)
      .where(eq(sampleBatches.phase, "open"))
      .orderBy(sampleBatches.createdAt)
      .limit(1);

    return batch ?? null;
  }

  /** What `/sample` shows, from the batch it serves (see `SampleBatchService.forSamplePage`). An open batch that is full shows closed. */
  static async pageState(db: SampleDatabase, now: Date): Promise<SamplePageState> {
    const batch = await SampleBatchService.forSamplePage(db);
    if (batch === null) {
      return { kind: "none" };
    }
    const shown = { label: batch.label, capacity: batch.capacity, paymentMethod: batch.paymentMethod };
    if (batch.phase !== "open") {
      return { kind: batch.phase, batch: shown };
    }
    const claimed = await SampleRequestService.countClaimed(db, batch.id, now);

    return claimed < batch.capacity ? { kind: "open", batch: shown, claimed } : { kind: "closed", batch: shown };
  }

  /** Writes `expired` on every hold whose window has passed. Returns how many it closed. */
  static async expireLapsedHolds(db: SampleDatabase, batchId: string, now: Date): Promise<number> {
    const rows = await db
      .update(sampleRequests)
      .set({ status: "expired" })
      .where(
        and(
          eq(sampleRequests.batchId, batchId),
          eq(sampleRequests.status, "pending_payment"),
          lte(sampleRequests.expiresAt, now)
        )
      )
      .returning({ id: sampleRequests.id });

    return rows.length;
  }

  /** Live holds plus paid and later, after closing lapsed holds. The number on the page. */
  static async countClaimed(db: SampleDatabase, batchId: string, now: Date): Promise<number> {
    await SampleRequestService.expireLapsedHolds(db, batchId, now);

    return SampleRequestService.countClaiming(db, batchId);
  }

  /** Slots taken in a batch's count, without expiring lapsed holds first. Test rows never count. */
  static async countClaiming(db: SampleDatabase, batchId: string): Promise<number> {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(sampleRequests)
      .where(
        and(eq(sampleRequests.batchId, batchId), inArray(sampleRequests.status, CLAIMING_STATUSES), eq(sampleRequests.isTest, false))
      );

    return row?.count ?? 0;
  }

  /**
   * Holds a box for one request, in one transaction with the batch row locked: a reported transfer from the
   * same email is returned untouched, lapsed holds are closed, a pending hold from the same email is replaced,
   * a paid box for the same email is returned instead, a full or closed batch is refused, and the next box
   * number is taken. A bank-transfer batch gives the request its payment code. A test claim only meets other
   * test claims and never counts toward capacity.
   */
  static async claim(
    db: SampleDatabase,
    batchId: string,
    values: ISampleRequestValues,
    now: Date,
    options: { isTest?: boolean } = {}
  ): Promise<ClaimResult> {
    const isTest = options.isTest ?? false;

    return db.transaction(async (tx) => {
      const [batch] = await tx.select().from(sampleBatches).where(eq(sampleBatches.id, batchId)).for("update");
      if (batch === undefined || batch.phase !== "open") {
        return { kind: "closed" };
      }

      await SampleRequestService.expireLapsedHolds(tx, batchId, now);
      await tx
        .update(sampleRequests)
        .set({ status: "expired" })
        // In every batch: one email never holds boxes in two batches at once.
        .where(
          and(eq(sampleRequests.email, values.email), eq(sampleRequests.status, "pending_payment"), eq(sampleRequests.isTest, isTest))
        );

      const existing = await SampleRequestService.findActiveByEmail(tx, values.email, { isTest });
      if (existing !== null) {
        return { kind: "already-requested", request: existing };
      }
      // They may already have paid: replacing this request would take their box. A founder decides it instead.
      const awaiting = await SampleRequestService.findAwaitingByEmail(tx, values.email, { isTest });
      if (awaiting !== null) {
        return { kind: "awaiting", request: awaiting };
      }

      if (!isTest && (await SampleRequestService.countClaiming(tx, batchId)) >= batch.capacity) {
        return { kind: "full" };
      }

      const [highest] = await tx
        .select({ boxNumber: max(sampleRequests.boxNumber) })
        .from(sampleRequests)
        .where(eq(sampleRequests.batchId, batchId));
      const boxNumber = (highest?.boxNumber ?? 0) + 1;
      const { attribution, wantsLaunchEmail, ...rest } = values;

      const [request] = await tx
        .insert(sampleRequests)
        .values({
          ...rest,
          ref: attribution.ref,
          utmSource: attribution.utmSource,
          utmMedium: attribution.utmMedium,
          utmCampaign: attribution.utmCampaign,
          utmContent: attribution.utmContent,
          utmTerm: attribution.utmTerm,
          batchId,
          boxNumber,
          accessToken: generateAccessToken(),
          paymentCode: batch.paymentMethod === "bank_transfer" ? await SampleRequestService.unusedPaymentCode(tx) : null,
          status: "pending_payment",
          isTest,
          consentedAt: wantsLaunchEmail ? now : null,
          createdAt: now,
          expiresAt: new Date(now.getTime() + batch.paymentWindowMinutes * MS_PER_MINUTE),
        })
        .returning();

      return { kind: "claimed", request };
    });
  }

  /** A payment code no request has yet. The unique index stays the final guard against a race between batches. */
  private static async unusedPaymentCode(db: SampleDatabase): Promise<string> {
    for (let attempt = 0; attempt < PAYMENT_CODE_ATTEMPTS; attempt += 1) {
      const code = generatePaymentCode();
      const [taken] = await db.select({ id: sampleRequests.id }).from(sampleRequests).where(eq(sampleRequests.paymentCode, code)).limit(1);
      if (taken === undefined) {
        return code;
      }
    }

    throw new Error("No unused payment code after several attempts.");
  }

  /**
   * Records a box handed over in person: delivered at once, in no batch, with no box number and no
   * delivery. An email that already owns a box is refused, the same rule as a claim.
   */
  static async seed(db: SampleDatabase, values: ISampleSeedValues, now: Date): Promise<SeedResult> {
    return db.transaction(async (tx) => {
      await tx
        .update(sampleRequests)
        .set({ status: "expired" })
        .where(and(eq(sampleRequests.email, values.email), eq(sampleRequests.status, "pending_payment"), eq(sampleRequests.isTest, false)));

      const existing = await SampleRequestService.findActiveByEmail(tx, values.email);
      if (existing !== null) {
        return { kind: "already-requested", request: existing };
      }

      const { attribution, wantsLaunchEmail, ...rest } = values;
      const [request] = await tx
        .insert(sampleRequests)
        .values({
          ...rest,
          ref: attribution.ref,
          utmSource: attribution.utmSource,
          utmMedium: attribution.utmMedium,
          utmCampaign: attribution.utmCampaign,
          utmContent: attribution.utmContent,
          utmTerm: attribution.utmTerm,
          source: "in_person",
          status: "delivered",
          deliveredAt: now,
          accessToken: generateAccessToken(),
          consentedAt: wantsLaunchEmail ? now : null,
          createdAt: now,
          expiresAt: now,
        })
        .returning();

      return { kind: "seeded", request };
    });
  }

  static async findBatch(db: SampleDatabase, batchId: string | null): Promise<SampleBatch | null> {
    if (batchId === null) return null;
    const [batch] = await db.select().from(sampleBatches).where(eq(sampleBatches.id, batchId)).limit(1);

    return batch ?? null;
  }

  static async findByToken(db: SampleDatabase, token: string): Promise<SampleRequest | null> {
    const [request] = await db.select().from(sampleRequests).where(eq(sampleRequests.accessToken, token)).limit(1);

    return request ?? null;
  }

  static async findById(db: SampleDatabase, id: string): Promise<SampleRequest | null> {
    const [request] = await db.select().from(sampleRequests).where(eq(sampleRequests.id, id)).limit(1);

    return request ?? null;
  }

  /** The newest paid, shipped or delivered request for an email, in any batch, among rows with the same test flag. */
  static async findActiveByEmail(db: SampleDatabase, email: string, options: { isTest?: boolean } = {}): Promise<SampleRequest | null> {
    const [request] = await db
      .select()
      .from(sampleRequests)
      .where(
        and(
          eq(sampleRequests.email, email.trim().toLowerCase()),
          inArray(sampleRequests.status, ACTIVE_STATUSES),
          eq(sampleRequests.isTest, options.isTest ?? false)
        )
      )
      .orderBy(desc(sampleRequests.createdAt))
      .limit(1);

    return request ?? null;
  }

  /** Whether a claim for this email would be refused: it owns a box, or reported a transfer, in any batch. */
  static async hasClaim(db: SampleDatabase, email: string, options: { isTest?: boolean } = {}): Promise<boolean> {
    const owned = await SampleRequestService.findActiveByEmail(db, email, options);

    return owned !== null || (await SampleRequestService.findAwaitingByEmail(db, email, options)) !== null;
  }

  /** The newest reported bank transfer for an email, in any batch, among rows with the same test flag. */
  static async findAwaitingByEmail(db: SampleDatabase, email: string, options: { isTest?: boolean } = {}): Promise<SampleRequest | null> {
    const [request] = await db
      .select()
      .from(sampleRequests)
      .where(
        and(
          eq(sampleRequests.email, email.trim().toLowerCase()),
          eq(sampleRequests.status, "awaiting_confirmation"),
          eq(sampleRequests.isTest, options.isTest ?? false)
        )
      )
      .orderBy(desc(sampleRequests.createdAt))
      .limit(1);

    return request ?? null;
  }

  /** Moves a request to paid the first time only; a request already paid returns null. */
  static async markPaid(db: SampleDatabase, requestId: string, paidAt: Date): Promise<SampleRequest | null> {
    const [request] = await db
      .update(sampleRequests)
      .set({ status: "paid", paidAt })
      .where(and(eq(sampleRequests.id, requestId), sql`${sampleRequests.paidAt} is null`))
      .returning();

    return request ?? null;
  }

  /**
   * Applies a settled payment with the batch row locked. A cancelled request, or an email that already
   * owns a box, is not paid again. Paying closes the same email's other holds, so they free their slots.
   */
  static async settle(db: SampleDatabase, requestId: string, paidAt: Date): Promise<SettleResult> {
    return db.transaction(async (tx) => {
      const unlocked = await SampleRequestService.findById(tx, requestId);
      if (unlocked === null) {
        return { kind: "repeat" };
      }
      if (unlocked.batchId !== null) {
        await tx.select({ id: sampleBatches.id }).from(sampleBatches).where(eq(sampleBatches.id, unlocked.batchId)).for("update");
      }
      const request = (await SampleRequestService.findById(tx, requestId)) ?? unlocked;
      if (request.paidAt !== null) {
        return { kind: "repeat" };
      }
      if (request.status === "cancelled" || (await SampleRequestService.findActiveByEmail(tx, request.email, { isTest: request.isTest })) !== null) {
        return { kind: "refund", request };
      }

      const paid = await SampleRequestService.markPaid(tx, request.id, paidAt);
      if (paid === null) {
        return { kind: "repeat" };
      }
      // A reported transfer goes too: the sampler now owns a box, and a second transfer becomes a refund.
      await tx
        .update(sampleRequests)
        .set({ status: "expired" })
        .where(
          and(
            eq(sampleRequests.email, request.email),
            inArray(sampleRequests.status, UNPAID_HOLDING_STATUSES),
            eq(sampleRequests.isTest, request.isTest),
            ne(sampleRequests.id, request.id)
          )
        );

      return { kind: "paid", request: paid };
    });
  }

  /** Leaves a founder the order to refund, keeping any note already on the request. */
  static async noteRefundDue(db: SampleDatabase, request: SampleRequest, orderId: string): Promise<void> {
    // Providers repeat notifications: one note per order id is enough.
    if (request.adminNote?.includes(`REFUND DUE: ${orderId}`) === true) {
      return;
    }
    const note = `REFUND DUE: ${orderId} was paid after this request closed or the email already had a box.`;
    await db
      .update(sampleRequests)
      .set({ adminNote: request.adminNote === null ? note : `${request.adminNote}\n${note}` })
      .where(eq(sampleRequests.id, request.id));
  }

  /** Claims the once-only paid email: true when this caller won. */
  static async claimPaidEmail(db: SampleDatabase, requestId: string, at: Date): Promise<boolean> {
    const rows = await db
      .update(sampleRequests)
      .set({ paidEmailSentAt: at })
      .where(and(eq(sampleRequests.id, requestId), isNull(sampleRequests.paidEmailSentAt)))
      .returning({ id: sampleRequests.id });

    return rows.length > 0;
  }

  /** Gives the claim back after a failed send, so the daily cron can retry. */
  static async releasePaidEmail(db: SampleDatabase, requestId: string): Promise<void> {
    await db.update(sampleRequests).set({ paidEmailSentAt: null }).where(eq(sampleRequests.id, requestId));
  }

  /** Paid requests whose confirmation email never went out. */
  static async duePaidEmails(db: SampleDatabase): Promise<SampleRequest[]> {
    return db
      .select()
      .from(sampleRequests)
      .where(and(isNotNull(sampleRequests.paidAt), isNull(sampleRequests.paidEmailSentAt), inArray(sampleRequests.status, ACTIVE_STATUSES)));
  }

  /** Writes `expired` on a pending request whose window has passed; otherwise returns it untouched. */
  static async markExpiredIfLapsed(db: SampleDatabase, request: SampleRequest, now: Date): Promise<SampleRequest> {
    if (request.status !== "pending_payment" || request.expiresAt.getTime() > now.getTime()) {
      return request;
    }
    const [updated] = await db
      .update(sampleRequests)
      .set({ status: "expired" })
      .where(and(eq(sampleRequests.id, request.id), eq(sampleRequests.status, "pending_payment")))
      .returning();

    // No row means a payment landed after `request` was read: the stored state wins.
    return updated ?? (await SampleRequestService.findById(db, request.id)) ?? request;
  }

  static async setStatus(
    db: SampleDatabase,
    id: string,
    status: SampleRequestStatus,
    patch: Partial<Pick<SampleRequest, "shippedAt" | "deliveredAt" | "adminNote">> = {}
  ): Promise<void> {
    await db.update(sampleRequests).set({ status, ...patch }).where(eq(sampleRequests.id, id));
  }

  /** Marks a request as a test order, or back to a real one. */
  static async setTest(db: SampleDatabase, id: string, isTest: boolean): Promise<void> {
    await db.update(sampleRequests).set({ isTest }).where(eq(sampleRequests.id, id));
  }

  static async setShopifyOutcome(db: SampleDatabase, id: string, outcome: string): Promise<void> {
    await db.update(sampleRequests).set({ shopifyOutcome: outcome }).where(eq(sampleRequests.id, id));
  }

  static async updateBatch(
    db: SampleDatabase,
    batchId: string,
    patch: { capacity?: number; phase?: SampleBatchPhase }
  ): Promise<void> {
    await db.update(sampleBatches).set(patch).where(eq(sampleBatches.id, batchId));
  }

  /** In-person rows for the Seeded page, newest first. Test rows only come back with `includeTest`, for the list. */
  static async listSeeded(db: SampleDatabase, { includeTest = false }: { includeTest?: boolean } = {}): Promise<SampleRequest[]> {
    return db
      .select()
      .from(sampleRequests)
      .where(and(eq(sampleRequests.source, "in_person"), includeTest ? undefined : eq(sampleRequests.isTest, false)))
      .orderBy(desc(sampleRequests.createdAt));
  }

  /** Requests for the admin table, newest box first. `query` matches a box number, a name, an email or a payment code. */
  static async listForAdmin(
    db: SampleDatabase,
    batchId: string,
    filter: { status?: SampleRequestStatus; query?: string }
  ): Promise<SampleRequest[]> {
    const conditions: SQL[] = [eq(sampleRequests.batchId, batchId)];
    if (filter.status !== undefined) {
      conditions.push(eq(sampleRequests.status, filter.status));
    }
    const query = (filter.query ?? "").trim();
    if (query !== "") {
      const digits = query.replace(/^b\d+-/i, "").replace(/^0+(?=\d)/, "");
      const pattern = `%${query.replace(/[%_\\]/g, (character) => `\\${character}`)}%`;
      const matches: SQL[] = [
        ilike(sampleRequests.fullName, pattern),
        ilike(sampleRequests.email, pattern),
        // Typed from the bank's note, so case and spacing vary.
        eq(sampleRequests.paymentCode, query.toUpperCase()),
      ];
      if (/^\d+$/.test(digits)) {
        matches.push(eq(sampleRequests.boxNumber, Number(digits)));
      }
      const anyMatch = or(...matches);
      if (anyMatch !== undefined) conditions.push(anyMatch);
    }

    return db
      .select()
      .from(sampleRequests)
      .where(and(...conditions))
      .orderBy(desc(sampleRequests.boxNumber));
  }

  /** How many requests sit in each status. */
  static async summary(db: SampleDatabase, batchId: string): Promise<Record<SampleRequestStatus, number>> {
    const rows = await db
      .select({ status: sampleRequests.status, count: sql<number>`count(*)::int` })
      .from(sampleRequests)
      .where(and(eq(sampleRequests.batchId, batchId), eq(sampleRequests.isTest, false)))
      .groupBy(sampleRequests.status);
    const summary: Record<SampleRequestStatus, number> = {
      pending_payment: 0,
      awaiting_confirmation: 0,
      paid: 0,
      shipped: 0,
      delivered: 0,
      expired: 0,
      cancelled: 0,
    };
    for (const row of rows) summary[row.status] = row.count;

    return summary;
  }

  /** `B01-042`: the human identifier printed in admin and emails. Null for an in-person request, which has no box. */
  static boxLabel(batchId: string | null, boxNumber: number | null): string | null {
    if (batchId === null || boxNumber === null) return null;
    return `${batchId.toUpperCase()}-${String(boxNumber).padStart(3, "0")}`;
  }

  /** `No. 042`: how the sampler reads their number. Empty for an in-person request, which has no box. */
  static boxWord(boxNumber: number | null): string {
    if (boxNumber === null) return "";
    return `No. ${String(boxNumber).padStart(3, "0")}`;
  }

  /** Whole minutes left in the hold, never negative. */
  static minutesLeft(request: SampleRequest, now: Date): number {
    return Math.max(0, Math.floor((request.expiresAt.getTime() - now.getTime()) / MS_PER_MINUTE));
  }
}
