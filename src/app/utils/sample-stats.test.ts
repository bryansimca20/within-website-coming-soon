import { describe, expect, test } from "vitest";

import type { SampleBatch, SampleRequest } from "@/db/schema";

import { minutesAfter, NOW, sampleValues } from "../../../test/sample-fixtures";
import { buildFunnel, buildLedger, buildTimeToPay, keepPeople } from "./sample-stats";

let counter = 0;

/** A full request row with the fixture answers; patch what the test cares about. */
function row(patch: Partial<SampleRequest> = {}): SampleRequest {
  counter += 1;
  const values = sampleValues();

  return {
    id: `req-${counter}`,
    batchId: "b01",
    boxNumber: counter,
    source: "shipped",
    isTest: false,
    accessToken: `token-${counter}`,
    status: "pending_payment",
    trainingTypes: values.trainingTypes,
    trainingOther: null,
    trainingPrimary: values.trainingPrimary,
    runClub: null,
    sessionsPerWeek: values.sessionsPerWeek,
    sessionLength: values.sessionLength,
    heardFrom: values.heardFrom,
    heardFromOther: null,
    whyReasons: values.whyReasons,
    whyOther: null,
    hopes: values.hopes,
    hopesOther: null,
    mainSport: null,
    mainSportOther: null,
    trainWhere: null,
    hydrationGoal: null,
    hydrationGoalOther: null,
    fullName: values.fullName,
    firstName: values.firstName,
    email: `person-${counter}@example.com`,
    whatsapp: values.whatsapp,
    instagramHandle: values.instagramHandle,
    addressLine: values.addressLine,
    deliveryNote: null,
    areaId: values.areaId,
    areaName: values.areaName,
    province: values.province,
    city: values.city,
    district: values.district,
    postalCode: values.postalCode,
    willShare: true,
    consentedAt: NOW,
    ref: null,
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
    utmContent: null,
    utmTerm: null,
    landingPath: null,
    courierCompany: "jne",
    courierType: "reg",
    courierServiceName: "JNE Reguler",
    shippingFee: 10000,
    shippingEta: "2 to 3 days",
    shopifyOutcome: null,
    paymentCode: null,
    transferReportedAt: null,
    createdAt: NOW,
    expiresAt: minutesAfter(60),
    paidAt: null,
    paidEmailSentAt: null,
    shippedAt: null,
    deliveredAt: null,
    feedbackReminderSentAt: null,
    adminNote: null,
    ...patch,
  };
}

function batch(patch: Partial<SampleBatch> = {}): SampleBatch {
  return { id: "b01", label: "Batch 01", capacity: 5, phase: "open", paymentMethod: "xendit", paymentWindowMinutes: 60, createdAt: NOW, ...patch };
}

const NO_REVIEWS: ReadonlySet<string> = new Set();

describe("keepPeople", () => {
  test("keeps one row per email, the furthest along", () => {
    const expired = row({ email: "A@example.com", status: "expired", createdAt: NOW });
    const paid = row({ email: "a@example.com", status: "paid", createdAt: minutesAfter(5), paidAt: minutesAfter(6) });

    expect(keepPeople([expired, paid]).map((kept) => kept.id)).toEqual([paid.id]);
  });

  test("keeps the newest row on a tie", () => {
    const older = row({ email: "b@example.com", createdAt: NOW });
    const newer = row({ email: "b@example.com", createdAt: minutesAfter(1) });

    expect(keepPeople([newer, older]).map((kept) => kept.id)).toEqual([newer.id]);
  });

  test("keeps a person whose only row was cancelled", () => {
    const cancelled = row({ status: "cancelled" });

    expect(keepPeople([cancelled])).toEqual([cancelled]);
  });
});

describe("buildFunnel", () => {
  test("counts people at each step and boxes still held", () => {
    const rows = [
      row({ status: "pending_payment" }),
      row({ status: "awaiting_confirmation" }),
      row({ status: "paid", paidAt: NOW }),
      row({ status: "shipped", paidAt: NOW }),
      row({ status: "delivered", paidAt: NOW }),
      row({ status: "expired" }),
      row({ status: "cancelled" }),
      // One person who started again: the expired hold is not a second person and not "did not pay".
      row({ email: "again@example.com", status: "expired", createdAt: NOW }),
      row({ email: "again@example.com", status: "paid", createdAt: minutesAfter(3), paidAt: minutesAfter(4) }),
    ];

    expect(buildFunnel(rows, NO_REVIEWS)).toEqual({ people: 8, paid: 4, shipped: 2, delivered: 1, checkedIn: 0, didNotPay: 1, holdingNow: 2 });
  });

  test("counts a reviewed box that is still shipped as delivered", () => {
    const shipped = row({ status: "shipped", paidAt: NOW });

    expect(buildFunnel([shipped], new Set([shipped.id]))).toMatchObject({ shipped: 1, delivered: 1, checkedIn: 1 });
  });
});

describe("buildTimeToPay", () => {
  test("sorts paid people into buckets and finds the median", () => {
    const people = [3, 10, 59, 61, 200, 2000].map((minutes) => row({ status: "paid", createdAt: NOW, paidAt: minutesAfter(minutes) }));
    const result = buildTimeToPay(people);

    expect(result.paid).toBe(6);
    expect(Object.fromEntries(result.buckets.map((bucket) => [bucket.key, bucket.count]))).toEqual({
      under_5: 1,
      from_5_to_15: 1,
      from_15_to_30: 0,
      from_30_to_60: 1,
      from_1_to_6_h: 2,
      from_6_to_24_h: 0,
      over_24_h: 1,
    });
    expect(result.withinHour).toBe(3);
    expect(result.medianMinutes).toBe(60);
    expect(result.hasBankTransfer).toBe(false);
  });

  test("puts a payment at exactly 5, 15 or 30 minutes in the next bucket", () => {
    const result = buildTimeToPay([5, 15, 30].map((minutes) => row({ status: "paid", paidAt: minutesAfter(minutes) })));

    expect(result.buckets.filter((bucket) => bucket.count > 0).map((bucket) => bucket.key)).toEqual(["from_5_to_15", "from_15_to_30", "from_30_to_60"]);
  });

  test("counts a payment in the 60th minute as within the hour", () => {
    expect(buildTimeToPay([row({ status: "paid", paidAt: minutesAfter(60) })]).withinHour).toBe(1);
  });

  test("counts a paid person with no paid time as paid but leaves them out of the buckets", () => {
    const result = buildTimeToPay([row({ status: "delivered", paidAt: null }), row({ status: "paid", paidAt: minutesAfter(2) })]);

    expect(result.paid).toBe(2);
    expect(result.buckets.reduce((total, bucket) => total + bucket.count, 0)).toBe(1);
    expect(result.medianMinutes).toBe(2);
  });

  test("flags bank transfers, whose paid time is when a founder confirmed", () => {
    expect(buildTimeToPay([row({ status: "paid", paidAt: minutesAfter(30), paymentCode: "AB12CD" })]).hasBankTransfer).toBe(true);
  });

  test("has no median when nobody paid", () => {
    expect(buildTimeToPay([row({ status: "expired" })])).toMatchObject({ paid: 0, withinHour: 0, medianMinutes: null });
  });
});

describe("buildLedger", () => {
  test("lists claimed boxes in box order, then open boxes up to capacity", () => {
    const delivered = row({ boxNumber: 3, status: "delivered", paidAt: NOW });
    const rows = [
      delivered,
      row({ boxNumber: 1, status: "pending_payment" }),
      row({ boxNumber: 2, status: "paid", paidAt: NOW }),
      row({ boxNumber: 4, status: "expired" }),
      row({ boxNumber: 5, status: "paid", paidAt: NOW, isTest: true }),
      row({ boxNumber: 1, status: "paid", batchId: "b02" }),
    ];
    const ledger = buildLedger(batch({ capacity: 5 }), rows, new Set([delivered.id]));

    expect(ledger.map((box) => [box.boxNumber, box.state])).toEqual([
      [1, "holding"],
      [2, "paid"],
      [3, "checked_in"],
      [null, "open"],
      [null, "open"],
    ]);
    expect(ledger[2]?.requestId).toBe(delivered.id);
  });

  test("shows every claimed box when capacity was lowered below them", () => {
    const rows = [1, 2, 3].map((boxNumber) => row({ boxNumber, status: "shipped", paidAt: NOW }));

    expect(buildLedger(batch({ capacity: 2 }), rows, NO_REVIEWS).map((box) => box.state)).toEqual(["shipped", "shipped", "shipped"]);
  });
});
