import "server-only";

import { and, asc, desc, eq } from "drizzle-orm";

import { generateOrderSuffix } from "@/app/utils/token";
import type { SampleDatabase } from "@/db/database";
import {
  type SampleBatch,
  type SamplePayment,
  type SamplePaymentProvider,
  type SamplePaymentStatus,
  samplePayments,
  type SampleRequest,
  sampleRequests,
} from "@/db/schema";

import { type IMidtransNotification, MidtransService, PaymentSignal } from "./midtrans.service";
import { SampleRequestService } from "./sample-request.service";
import { type IXenditSession, XenditService } from "./xendit.service";

/** What applying a provider's status to an attempt did. */
export type ApplyNotificationResult =
  | { kind: "paid"; request: SampleRequest }
  | { kind: "refund" }
  | { kind: "updated" }
  | { kind: "unknown" }
  | { kind: "ignored" };

/** What the status page gets when it asks to pay. */
export type ReopenResult =
  | { kind: "token"; payment: SamplePayment }
  | { kind: "paid"; request: SampleRequest }
  | { kind: "lapsed" }
  | { kind: "not-pending" }
  | { kind: "error" };

/** One provider status, reduced to what the attempt row and the request need. */
interface IAttemptUpdate {
  signal: PaymentSignal;
  status: SamplePaymentStatus;
  paymentType?: string;
  transactionId?: string;
  transactionTime?: string;
}

/** Payment attempts: one Snap transaction or Xendit session each, several per request if the first ones lapse. */
export class SamplePaymentService {
  /** `WS-B01-042-AB12CD`: unique per attempt, readable in the Midtrans and Xendit dashboards. */
  static buildOrderId(batchId: string, boxNumber: number, suffix: string): string {
    return `WS-${SampleRequestService.boxLabel(batchId, boxNumber)}-${suffix}`;
  }

  /** A request keeps the provider it started with; only its first attempt follows the batch. */
  static providerFor(batch: SampleBatch, latest: SamplePayment | null): SamplePaymentProvider {
    if (latest !== null) {
      return latest.provider;
    }

    return batch.paymentMethod === "xendit" ? "xendit" : "midtrans";
  }

  /** Opens a Snap transaction or a Xendit session for the time left in the hold and stores the attempt. */
  static async createAttempt(
    db: SampleDatabase,
    request: SampleRequest,
    batch: SampleBatch,
    now: Date,
    finishUrl: string,
    provider: SamplePaymentProvider
  ): Promise<SamplePayment | null> {
    const { boxNumber, shippingFee, courierServiceName, addressLine, city, postalCode } = request;
    // Only shipped requests are paid, and they always carry these.
    if (boxNumber === null || shippingFee === null || courierServiceName === null || addressLine === null || city === null || postalCode === null) {
      return null;
    }
    const expiryMinutes = SampleRequestService.minutesLeft(request, now);
    if (expiryMinutes < 1) {
      return null;
    }

    const orderId = SamplePaymentService.buildOrderId(batch.id, boxNumber, generateOrderSuffix());
    const itemName = `Shipping: ${courierServiceName}`;
    let opened: { snapToken: string | null; url: string; xenditSessionId: string | null } | null;
    if (provider === "xendit") {
      const session = await XenditService.createSession({
        orderId,
        amount: shippingFee,
        expiresAt: request.expiresAt,
        description: itemName,
        returnUrl: finishUrl,
        customerName: request.firstName,
      });
      opened = session === null ? null : { snapToken: null, url: session.url, xenditSessionId: session.sessionId };
    } else {
      const snap = await MidtransService.createSnapTransaction({
        orderId,
        grossAmount: shippingFee,
        expiryMinutes,
        itemName,
        finishUrl,
        customer: {
          firstName: request.firstName,
          lastName: request.fullName.slice(request.firstName.length).trim() || null,
          email: request.email,
          phone: request.whatsapp,
          address: addressLine,
          city,
          postalCode,
        },
      });
      opened = snap === null ? null : { snapToken: snap.token, url: snap.redirectUrl, xenditSessionId: null };
    }
    if (opened === null) {
      return null;
    }

    const [payment] = await db
      .insert(samplePayments)
      .values({
        requestId: request.id,
        provider,
        midtransOrderId: orderId,
        xenditSessionId: opened.xenditSessionId,
        grossAmount: shippingFee,
        snapToken: opened.snapToken,
        snapRedirectUrl: opened.url,
        status: "pending",
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return payment ?? null;
  }

  static async latestForRequest(db: SampleDatabase, requestId: string): Promise<SamplePayment | null> {
    const [payment] = await db
      .select()
      .from(samplePayments)
      .where(eq(samplePayments.requestId, requestId))
      .orderBy(desc(samplePayments.createdAt))
      .limit(1);

    return payment ?? null;
  }

  static async findByOrderId(db: SampleDatabase, orderId: string): Promise<SamplePayment | null> {
    const [payment] = await db.select().from(samplePayments).where(eq(samplePayments.midtransOrderId, orderId)).limit(1);

    return payment ?? null;
  }

  static async findBySessionId(db: SampleDatabase, sessionId: string): Promise<SamplePayment | null> {
    const [payment] = await db.select().from(samplePayments).where(eq(samplePayments.xenditSessionId, sessionId)).limit(1);

    return payment ?? null;
  }

  /** The open attempt if one is still pending; otherwise a fresh one, as long as the hold stands. */
  static async reopen(
    db: SampleDatabase,
    request: SampleRequest,
    batch: SampleBatch,
    now: Date,
    finishUrl: string
  ): Promise<ReopenResult> {
    if (request.status !== "pending_payment") {
      return { kind: "not-pending" };
    }
    const current = await SampleRequestService.markExpiredIfLapsed(db, request, now);
    if (current.status === "expired") {
      return { kind: "lapsed" };
    }

    let latest = await SamplePaymentService.latestForRequest(db, request.id);
    if (latest !== null && latest.status === "pending") {
      // Our row can lag the provider when the expire notification is late or never configured.
      const applied = await SamplePaymentService.refreshAttempt(db, latest, now);
      if (applied?.kind === "paid") {
        return { kind: "paid", request: applied.request };
      }
      latest = await SamplePaymentService.latestForRequest(db, request.id);
      if (latest !== null && latest.status === "pending") {
        return { kind: "token", payment: latest };
      }
    }

    const provider = SamplePaymentService.providerFor(batch, latest);
    const payment = await SamplePaymentService.createAttempt(db, current, batch, now, finishUrl, provider);

    return payment === null ? { kind: "error" } : { kind: "token", payment };
  }

  /**
   * For the status page: asks Xendit about the request's open session, so a sampler back from paying sees it
   * before the webhook lands. An expired hold is asked too: the session closes with the hold, so a payment in its
   * last seconds can land after it lapsed. Null when there is nothing to ask or Xendit cannot be reached.
   */
  static async syncPendingXendit(
    db: SampleDatabase,
    request: SampleRequest,
    now: Date,
    timeoutMs?: number
  ): Promise<ApplyNotificationResult | null> {
    if (request.status !== "pending_payment" && request.status !== "expired") {
      return null;
    }
    const latest = await SamplePaymentService.latestForRequest(db, request.id);
    if (latest === null || latest.provider !== "xendit" || latest.status !== "pending" || latest.xenditSessionId === null) {
      return null;
    }
    const live = await XenditService.fetchSession(latest.xenditSessionId, timeoutMs);

    return live === null ? null : SamplePaymentService.applyXenditSession(db, live, now);
  }

  /** Re-reads one attempt from its provider and applies it. Null when the provider cannot be reached. */
  private static async refreshAttempt(db: SampleDatabase, attempt: SamplePayment, now: Date): Promise<ApplyNotificationResult | null> {
    if (attempt.provider === "xendit") {
      if (attempt.xenditSessionId === null) {
        return null;
      }
      const live = await XenditService.fetchSession(attempt.xenditSessionId);
      return live === null ? null : SamplePaymentService.applyXenditSession(db, live, now);
    }
    const live = await MidtransService.fetchStatus(attempt.midtransOrderId);

    return live === null ? null : SamplePaymentService.applyNotification(db, live, now);
  }

  /** Applies one verified Midtrans notification to its attempt. */
  static async applyNotification(
    db: SampleDatabase,
    notification: IMidtransNotification,
    now: Date
  ): Promise<ApplyNotificationResult> {
    const payment = await SamplePaymentService.findByOrderId(db, notification.order_id);
    if (payment === null) {
      return { kind: "unknown" };
    }

    return SamplePaymentService.applyAttemptUpdate(
      db,
      payment,
      {
        signal: MidtransService.interpretNotification(notification),
        status: MidtransService.toPaymentStatus(notification),
        paymentType: notification.payment_type,
        transactionId: notification.transaction_id,
        transactionTime: notification.transaction_time,
      },
      now
    );
  }

  /** Applies a Xendit session, as re-fetched from Xendit, to its attempt. */
  static async applyXenditSession(db: SampleDatabase, session: IXenditSession, now: Date): Promise<ApplyNotificationResult> {
    const payment = await SamplePaymentService.findBySessionId(db, session.sessionId);
    if (payment === null) {
      return { kind: "unknown" };
    }
    const signal = XenditService.isPaid(session.status)
      ? PaymentSignal.Paid
      : XenditService.isOver(session.status)
        ? PaymentSignal.Lapsed
        : session.status === "ACTIVE"
          ? PaymentSignal.Pending
          : PaymentSignal.Ignore;

    return SamplePaymentService.applyAttemptUpdate(
      db,
      payment,
      { signal, status: XenditService.toPaymentStatus(session.status), paymentType: "QRIS", transactionId: session.paymentId ?? undefined },
      now
    );
  }

  /**
   * Writes one provider status to its attempt. A settled attempt never moves backwards,
   * and the request is paid at most once, even when the provider repeats itself.
   */
  private static async applyAttemptUpdate(
    db: SampleDatabase,
    payment: SamplePayment,
    update: IAttemptUpdate,
    now: Date
  ): Promise<ApplyNotificationResult> {
    const { signal } = update;
    if (signal === PaymentSignal.Ignore || (payment.status === "settlement" && signal !== PaymentSignal.Paid)) {
      return { kind: "ignored" };
    }

    await db
      .update(samplePayments)
      .set({
        status: signal === PaymentSignal.Paid ? "settlement" : update.status,
        paymentType: update.paymentType ?? payment.paymentType,
        transactionId: update.transactionId ?? payment.transactionId,
        transactionTime: update.transactionTime ?? payment.transactionTime,
        settledAt: signal === PaymentSignal.Paid ? (payment.settledAt ?? now) : payment.settledAt,
        updatedAt: now,
      })
      .where(eq(samplePayments.id, payment.id));

    if (signal !== PaymentSignal.Paid) {
      return { kind: "updated" };
    }

    const settled = await SampleRequestService.settle(db, payment.requestId, now);
    if (settled.kind === "refund") {
      console.error(`[${payment.provider}] paid attempt needs a refund`, payment.midtransOrderId);
      await SampleRequestService.noteRefundDue(db, settled.request, payment.midtransOrderId);
    }
    if (settled.kind === "repeat") {
      return SamplePaymentService.flagSecondCharge(db, payment);
    }

    return settled.kind === "refund" ? { kind: "refund" } : { kind: "paid", request: settled.request };
  }

  /**
   * The request was paid already. A replay of the attempt that paid it is harmless; any other settled attempt
   * is a second charge, so its order gets a refund note.
   */
  private static async flagSecondCharge(db: SampleDatabase, payment: SamplePayment): Promise<ApplyNotificationResult> {
    const [first] = await db
      .select({ id: samplePayments.id })
      .from(samplePayments)
      .where(and(eq(samplePayments.requestId, payment.requestId), eq(samplePayments.status, "settlement")))
      .orderBy(asc(samplePayments.settledAt), asc(samplePayments.createdAt))
      .limit(1);
    if (first === undefined || first.id === payment.id) {
      return { kind: "updated" };
    }
    const request = await SampleRequestService.findById(db, payment.requestId);
    if (request !== null) {
      console.error(`[${payment.provider}] second payment on a paid request needs a refund`, payment.midtransOrderId);
      await SampleRequestService.noteRefundDue(db, request, payment.midtransOrderId);
    }

    return { kind: "refund" };
  }

  /** Stops every open attempt on a request a founder cancelled. */
  static async cancelForRequest(db: SampleDatabase, requestId: string, now: Date): Promise<void> {
    const attempts = await db
      .select()
      .from(samplePayments)
      .where(and(eq(samplePayments.requestId, requestId), eq(samplePayments.status, "pending")));
    await SamplePaymentService.cancelAttempts(db, attempts, now);
  }

  /** Stops open attempts on this email's expired holds, which the provider would otherwise still let them pay. */
  static async cancelSuperseded(db: SampleDatabase, email: string, now: Date): Promise<void> {
    const rows = await db
      .select({ attempt: samplePayments })
      .from(samplePayments)
      .innerJoin(sampleRequests, eq(samplePayments.requestId, sampleRequests.id))
      .where(and(eq(sampleRequests.email, email), eq(sampleRequests.status, "expired"), eq(samplePayments.status, "pending")));
    await SamplePaymentService.cancelAttempts(db, rows.map((row) => row.attempt), now);
  }

  private static async cancelAttempts(db: SampleDatabase, attempts: SamplePayment[], now: Date): Promise<void> {
    for (const attempt of attempts) {
      const cancelled =
        attempt.provider === "xendit"
          ? attempt.xenditSessionId !== null && (await XenditService.cancelSession(attempt.xenditSessionId))
          : await MidtransService.cancelTransaction(attempt.midtransOrderId);
      if (cancelled) {
        await db.update(samplePayments).set({ status: "cancel", updatedAt: now }).where(eq(samplePayments.id, attempt.id));
      }
    }
  }
}
