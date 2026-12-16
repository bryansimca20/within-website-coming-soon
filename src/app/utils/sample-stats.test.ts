import { describe, expect, test } from "vitest";

import type { SampleBatch, SampleRequest } from "@/db/schema";
import type { IReviewRow } from "@/services/sample-review.service";

import { minutesAfter, NOW, sampleValues } from "../../../test/sample-fixtures";
import { buildBatchRows, buildFunnel, buildLedger, buildScopeStats, buildTimeToPay, groupText, keepPeople, OTHER_CITIES } from "./sample-stats";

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

function review(patch: Partial<IReviewRow> = {}): IReviewRow {
  counter += 1;

  return { id: `rev-${counter}`, requestId: null, batchId: "b01", source: "shipped", name: null, boxLabel: null, rating: null, headline: null, review: null, taste: null, effectiveness: null, felt: [], feltOther: null, shareConsent: null, createdAt: NOW, ...patch };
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

    expect(buildFunnel(rows, NO_REVIEWS)).toEqual({ people: 8, paid: 4, shipped: 2, delivered: 1, checkedIn: 0, didNotPay: 1, cancelled: 1, holdingNow: 2 });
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

describe("buildScopeStats", () => {
  test("counts pick-all answers against the people who answered, every option listed", () => {
    const requests = [row({ trainingTypes: ["running", "hyrox"] }), row({ trainingTypes: ["running"] }), row({ trainingTypes: [] })];
    const { training } = buildScopeStats({ batches: [batch()], requests, reviews: [] }, "b01");

    expect(training.answered).toBe(2);
    expect(training.counts).toEqual([
      { key: "running", count: 2 },
      { key: "hyrox", count: 1 },
      { key: "gym", count: 0 },
      { key: "cycling", count: 0 },
      { key: "padel", count: 0 },
      { key: "other", count: 0 },
    ]);
  });

  test("keeps the five biggest cities and sums the rest", () => {
    const cities = ["Jakarta Selatan", "Jakarta Selatan", "Jakarta Selatan", "Tangerang", "Tangerang", "Bandung", "Bekasi", "Bogor", "Depok", "Jakarta Barat"];
    const { cities: result } = buildScopeStats({ batches: [batch()], requests: cities.map((city) => row({ city })), reviews: [] }, "b01");

    expect(result.answered).toBe(10);
    expect(result.counts).toEqual([
      { key: "Jakarta Selatan", count: 3 },
      { key: "Tangerang", count: 2 },
      { key: "Bandung", count: 1 },
      { key: "Bekasi", count: 1 },
      { key: "Bogor", count: 1 },
      { key: OTHER_CITIES, count: 2 },
    ]);
  });

  test("keeps the option order for sessions a week", () => {
    const requests = [...[1, 2, 3].map(() => row({ sessionsPerWeek: "five_plus" })), row({ sessionsPerWeek: "one_to_two" })];

    expect(buildScopeStats({ batches: [batch()], requests, reviews: [] }, "b01").sessionsPerWeek.counts).toEqual([
      { key: "one_to_two", count: 1 },
      { key: "three_to_four", count: 0 },
      { key: "five_plus", count: 3 },
    ]);
  });

  test("pairs what people hoped for with what reviewers felt, each against its own base", () => {
    const first = row({ hopes: ["less_cramping"] });
    const second = row({ hopes: ["less_cramping"] });
    const reviews = [review({ requestId: first.id, felt: ["less_cramping", "no_difference"] })];
    const { hopedFelt } = buildScopeStats({ batches: [batch()], requests: [first, second], reviews }, "b01");

    expect(hopedFelt).toEqual({
      hopedAnswered: 2,
      feltAnswered: 1,
      rows: [
        { key: "more_energy", hoped: 0, felt: 0 },
        { key: "less_cramping", hoped: 2, felt: 1 },
        { key: "faster_recovery", hoped: 0, felt: 0 },
        { key: "felt_hydrated", hoped: 0, felt: 0 },
      ],
    });
  });

  test("returns zeros and no averages for an empty scope", () => {
    const stats = buildScopeStats({ batches: [], requests: [], reviews: [] }, null);

    expect(stats.funnel.people).toBe(0);
    expect(stats.training.answered).toBe(0);
    expect(stats.cities.counts).toEqual([]);
    expect(stats.ratings.average).toBeNull();
    expect(stats.timeToPay.medianMinutes).toBeNull();
  });

  test("counts a person once across batches in All batches, but per batch in a batch", () => {
    const requests = [
      row({ email: "x@example.com", batchId: "b01", status: "expired" }),
      row({ email: "x@example.com", batchId: "b02", status: "paid", paidAt: minutesAfter(10), createdAt: minutesAfter(5) }),
    ];
    const input = { batches: [batch(), batch({ id: "b02", label: "Batch 02" })], requests, reviews: [] };

    expect(buildScopeStats(input, null).funnel).toMatchObject({ people: 1, paid: 1, didNotPay: 0 });
    expect(buildScopeStats(input, "b01").funnel).toMatchObject({ people: 1, paid: 0, didNotPay: 1 });
  });

  test("leaves out test and seeded requests", () => {
    const requests = [row(), row({ isTest: true }), row({ source: "in_person", batchId: null, boxNumber: null })];

    expect(buildScopeStats({ batches: [batch()], requests, reviews: [] }, null).funnel.people).toBe(1);
  });
});

describe("buildBatchRows", () => {
  test("lists batches newest first with their own payment speed and stars", () => {
    const fast = row({ batchId: "b01", status: "paid", paidAt: minutesAfter(30) });
    const slow = row({ batchId: "b01", status: "paid", paidAt: minutesAfter(90) });
    const second = row({ batchId: "b02", status: "paid", paidAt: minutesAfter(10) });
    const reviews = [review({ requestId: fast.id, rating: 4 }), review({ requestId: second.id, batchId: "b02", rating: 2 })];
    const rows = buildBatchRows({ batches: [batch(), batch({ id: "b02", label: "Batch 02" })], requests: [fast, slow, second], reviews });

    expect(rows.map((batchRow) => [batchRow.batch.id, batchRow.funnel.paid, batchRow.paidWithinHour, batchRow.averageStars])).toEqual([
      ["b02", 1, 1, 2],
      ["b01", 2, 1, 4],
    ]);
  });
});

describe("groupText", () => {
  test("groups the same text across case and spaces, skipping empty answers", () => {
    expect(groupText(["Trail running", " trail  running ", "Swimming", null, "", "   "])).toEqual({
      answered: 3,
      groups: [
        { text: "Trail running", count: 2 },
        { text: "Swimming", count: 1 },
      ],
    });
  });

  test("orders ties by text, ignoring case", () => {
    expect(groupText(["b", "A"]).groups.map((group) => group.text)).toEqual(["A", "b"]);
  });
});

describe("buildScopeStats written answers", () => {
  test("reads only the kept row of each person and never a test row", () => {
    const requests = [
      row({ email: "swap@example.com", status: "expired", createdAt: NOW, trainingTypes: ["other"], trainingOther: "Swim" }),
      row({ email: "swap@example.com", status: "paid", createdAt: minutesAfter(5), paidAt: minutesAfter(6), trainingTypes: ["other"], trainingOther: "Rowing" }),
      row({ isTest: true, trainingTypes: ["other"], trainingOther: "Test sport" }),
    ];

    expect(buildScopeStats({ batches: [batch()], requests, reviews: [] }, "b01").written.training).toEqual({ answered: 1, groups: [{ text: "Rowing", count: 1 }] });
  });

  test("reads felt text from reviews in scope only, and clubs from the form", () => {
    const inside = row({ runClub: "Bandung Runners" });
    const outside = row({ batchId: "b02" });
    const reviews = [review({ requestId: inside.id, feltOther: "Less tired" }), review({ requestId: outside.id, feltOther: "Not counted" })];
    const { written } = buildScopeStats({ batches: [batch()], requests: [inside, outside], reviews }, "b01");

    expect(written.felt.groups).toEqual([{ text: "Less tired", count: 1 }]);
    expect(written.clubs.groups).toEqual([{ text: "Bandung Runners", count: 1 }]);
  });
});
