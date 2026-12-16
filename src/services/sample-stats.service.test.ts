import { afterEach, beforeEach, describe, expect, test } from "vitest";

import type { SampleDatabase } from "@/db/database";
import { sampleFeedback } from "@/db/schema";

import { makeTestDb } from "../../test/sample-db";
import { minutesAfter, NOW, sampleValues, seedValues } from "../../test/sample-fixtures";
import { SampleRequestService } from "./sample-request.service";
import { SampleStatsService } from "./sample-stats.service";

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

describe("SampleStatsService.load", () => {
  test("loads real shipped requests only, every batch and the reviews", async () => {
    const real = await SampleRequestService.claim(db, "b01", sampleValues({ email: "real@example.com" }), NOW);
    await SampleRequestService.claim(db, "b01", sampleValues({ email: "test@example.com" }), NOW, { isTest: true });
    await SampleRequestService.seed(db, seedValues({ email: "seeded@example.com" }), NOW);
    if (real.kind !== "claimed") throw new Error(real.kind);
    await db.insert(sampleFeedback).values({ requestId: real.request.id, email: "real@example.com", rating: 5, feltOther: "Calmer" });

    const input = await SampleStatsService.load(db, NOW);

    expect(input.requests.map((request) => request.email)).toEqual(["real@example.com"]);
    expect(input.batches.map((batch) => batch.id)).toEqual(["b01"]);
    expect(input.reviews.map((review) => [review.requestId, review.rating, review.feltOther])).toEqual([[real.request.id, 5, "Calmer"]]);
  });

  test("expires lapsed holds before anything is counted", async () => {
    await SampleRequestService.claim(db, "b01", sampleValues(), NOW);

    const input = await SampleStatsService.load(db, minutesAfter(1441));

    expect(input.requests.map((request) => request.status)).toEqual(["expired"]);
  });
});
