import "server-only";

import { and, asc, desc, eq, isNull } from "drizzle-orm";

import type { SampleDatabase } from "@/db/database";
import { type SampleRequest, type SampleShipment, sampleShipments } from "@/db/schema";

import {
  BiteshipService,
  type IBiteshipOrder,
  isBookable,
  phaseForBiteshipStatus,
  readSampleOrigin,
  ShipmentPhase,
} from "./biteship.service";
import { SampleRequestService } from "./sample-request.service";

/** One shipping run: which paid requests, and when the courier should collect. */
export interface IShipRunInput {
  requestIds: string[];
  deliveryType: "now" | "scheduled";
  deliveryDate: string | null;
  deliveryTime: string | null;
}

/** The outcome for one request in a run. */
export interface IShipRunResult {
  requestId: string;
  boxLabel: string;
  ok: boolean;
  waybillId: string | null;
  error: string | null;
}

/** A refreshed shipment, and which sampler email is now due, if any. */
export interface SnapshotResult {
  shipment: SampleShipment;
  dueEmail: "shipped" | "delivered" | null;
}

/** Pickups are scheduled in Jakarta time. */
const JAKARTA_OFFSET = "+07:00";

/** Biteship orders for requests: booking runs, applying what Biteship reports, email guards. */
export class SampleShipmentService {
  /**
   * `B01-042-1-3F9A2C`: Biteship's reference id, unique per attempt. The request's own code keeps it unique when a
   * deleted request's box number is reused, and stays the same on a retry, so Biteship still refuses a double booking.
   */
  static referenceId(boxLabel: string, attempt: number, requestId: string): string {
    return `${boxLabel}-${attempt}-${requestId.slice(0, 6).toUpperCase()}`;
  }

  /** Books one Biteship order per request. One failure never stops the others. */
  static async bookRun(db: SampleDatabase, input: IShipRunInput, now: Date): Promise<IShipRunResult[]> {
    const origin = readSampleOrigin();
    const results: IShipRunResult[] = [];

    for (const requestId of input.requestIds) {
      const request = await SampleRequestService.findById(db, requestId);
      if (request === null) {
        results.push({ requestId, boxLabel: "", ok: false, waybillId: null, error: "Request not found." });
        continue;
      }
      const boxLabel = SampleRequestService.boxLabel(request.batchId, request.boxNumber) ?? "In person";
      const attempts = await SampleShipmentService.listAttempts(db, requestId);
      const latestStatus = attempts.at(-1)?.status ?? null;
      if (!isBookable(request.status, latestStatus)) {
        const shipmentNote = latestStatus === null ? "" : `, shipment is ${latestStatus}`;
        results.push({ requestId, boxLabel, ok: false, waybillId: null, error: `Not bookable: status is ${request.status}${shipmentNote}.` });
        continue;
      }

      const { courierCompany, courierType, addressLine, areaId, postalCode } = request;
      if (courierCompany === null || courierType === null || addressLine === null || areaId === null || postalCode === null) {
        results.push({ requestId, boxLabel, ok: false, waybillId: null, error: "Not bookable: no delivery details." });
        continue;
      }
      const attempt = attempts.length + 1;
      const referenceId = SampleShipmentService.referenceId(boxLabel, attempt, requestId);
      const booked = await BiteshipService.createOrder({
        referenceId,
        courierCompany,
        courierType,
        deliveryType: input.deliveryType,
        deliveryDate: input.deliveryType === "scheduled" ? input.deliveryDate : null,
        deliveryTime: input.deliveryType === "scheduled" ? input.deliveryTime : null,
        destination: {
          name: request.fullName,
          phone: request.whatsapp,
          email: request.email,
          address: addressLine,
          note: request.deliveryNote,
          areaId,
          postalCode,
        },
        origin,
      });
      if (!booked.ok) {
        // Founders only: Biteship's own reason (balance, address, courier) is what they need to fix it.
        results.push({ requestId, boxLabel, ok: false, waybillId: null, error: `Biteship refused the order: ${booked.reason}` });
        continue;
      }
      const { order } = booked;

      try {
        await db.insert(sampleShipments).values({
          requestId,
          attempt,
          referenceId,
          biteshipOrderId: order.id,
          trackingId: order.trackingId,
          waybillId: order.waybillId,
          courierCompany,
          courierType,
          trackingLink: order.trackingLink,
          status: order.status,
          price: order.price,
          deliveryType: input.deliveryType,
          scheduledFor: SampleShipmentService.scheduledFor(input),
          history: order.history,
          createdAt: now,
          updatedAt: now,
        });
      } catch (error) {
        // Two runs at once share a reference, so Biteship gave both the same order and only one row can hold it.
        console.error("[ship-run] order booked but not saved", referenceId, error);
        results.push({ requestId, boxLabel, ok: false, waybillId: null, error: "Booked with Biteship but not saved. Refresh before booking again." });
        continue;
      }
      results.push({ requestId, boxLabel, ok: true, waybillId: order.waybillId, error: null });
    }

    return results;
  }

  private static scheduledFor(input: IShipRunInput): Date | null {
    if (input.deliveryType !== "scheduled" || input.deliveryDate === null || input.deliveryTime === null) {
      return null;
    }
    const scheduled = new Date(`${input.deliveryDate}T${input.deliveryTime}:00${JAKARTA_OFFSET}`);

    return Number.isNaN(scheduled.getTime()) ? null : scheduled;
  }

  static async latestForRequest(db: SampleDatabase, requestId: string): Promise<SampleShipment | null> {
    const [shipment] = await db
      .select()
      .from(sampleShipments)
      .where(eq(sampleShipments.requestId, requestId))
      .orderBy(desc(sampleShipments.attempt))
      .limit(1);

    return shipment ?? null;
  }

  static async listAttempts(db: SampleDatabase, requestId: string): Promise<SampleShipment[]> {
    return db
      .select()
      .from(sampleShipments)
      .where(eq(sampleShipments.requestId, requestId))
      .orderBy(asc(sampleShipments.attempt));
  }

  static async findByBiteshipOrderId(db: SampleDatabase, orderId: string): Promise<SampleShipment | null> {
    const [shipment] = await db
      .select()
      .from(sampleShipments)
      .where(eq(sampleShipments.biteshipOrderId, orderId))
      .limit(1);

    return shipment ?? null;
  }

  /**
   * Stores what Biteship reports and moves the request forward (never back). Says which email
   * is due: delivered when the box landed and that email has not gone, else shipped when the
   * courier has it and that email has not gone.
   */
  static async applyOrderSnapshot(
    db: SampleDatabase,
    shipment: SampleShipment,
    order: IBiteshipOrder,
    now: Date
  ): Promise<SnapshotResult> {
    const [updated] = await db
      .update(sampleShipments)
      .set({
        status: order.status,
        trackingId: order.trackingId ?? shipment.trackingId,
        waybillId: order.waybillId ?? shipment.waybillId,
        trackingLink: order.trackingLink ?? shipment.trackingLink,
        price: order.price ?? shipment.price,
        history: order.history,
        updatedAt: now,
      })
      .where(eq(sampleShipments.id, shipment.id))
      .returning();
    const current = updated ?? shipment;

    const phase = phaseForBiteshipStatus(order.status);
    const request = await SampleRequestService.findById(db, shipment.requestId);
    if (request !== null) {
      await SampleShipmentService.advanceRequest(db, request, phase, now);
    }

    let dueEmail: SnapshotResult["dueEmail"] = null;
    if (phase === ShipmentPhase.Delivered && current.deliveredEmailSentAt === null) {
      dueEmail = "delivered";
    } else if (phase === ShipmentPhase.Shipped && current.shippedEmailSentAt === null) {
      dueEmail = "shipped";
    }

    return { shipment: current, dueEmail };
  }

  /** paid → shipped → delivered, each timestamp written once; anything else leaves the request alone. */
  private static async advanceRequest(
    db: SampleDatabase,
    request: SampleRequest,
    phase: ShipmentPhase,
    now: Date
  ): Promise<void> {
    const reachedShipped = phase === ShipmentPhase.Shipped || phase === ShipmentPhase.Delivered;
    const patch: { shippedAt?: Date; deliveredAt?: Date } = {};
    let status = request.status;

    if (reachedShipped && request.shippedAt === null) {
      patch.shippedAt = now;
      if (status === "paid") {
        status = "shipped";
      }
    }
    if (phase === ShipmentPhase.Delivered && request.deliveredAt === null) {
      patch.deliveredAt = now;
      if (status === "paid" || status === "shipped") {
        status = "delivered";
      }
    }

    if (status !== request.status || Object.keys(patch).length > 0) {
      await SampleRequestService.setStatus(db, request.id, status, patch);
    }
  }

  /**
   * Claims the right to send a once-only email: an atomic `UPDATE … WHERE sent_at IS NULL`, so two
   * webhooks racing on the same status cannot both send. True when this caller won.
   */
  static async claimEmail(db: SampleDatabase, shipmentId: string, kind: "shipped" | "delivered", at: Date): Promise<boolean> {
    const column = kind === "shipped" ? sampleShipments.shippedEmailSentAt : sampleShipments.deliveredEmailSentAt;
    const rows = await db
      .update(sampleShipments)
      .set(kind === "shipped" ? { shippedEmailSentAt: at } : { deliveredEmailSentAt: at })
      .where(and(eq(sampleShipments.id, shipmentId), isNull(column)))
      .returning({ id: sampleShipments.id });

    return rows.length > 0;
  }

  /** Gives a claim back after a failed send, so the next webhook or an admin refresh can retry. */
  static async releaseEmail(db: SampleDatabase, shipmentId: string, kind: "shipped" | "delivered"): Promise<void> {
    await db
      .update(sampleShipments)
      .set(kind === "shipped" ? { shippedEmailSentAt: null } : { deliveredEmailSentAt: null })
      .where(eq(sampleShipments.id, shipmentId));
  }

}
