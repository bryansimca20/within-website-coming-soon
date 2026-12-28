import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { SampleDatabase } from "@/db/database";
import { waitlistSettings } from "@/db/schema";

import { makeTestDb } from "../../test/sample-db";
import { WaitlistSettingsService } from "./waitlist-settings.service";

const NOW = new Date("2027-01-01T03:00:00Z");
const CLOSES_AT = new Date("2027-01-15T16:59:00Z");

describe("WaitlistSettingsService", () => {
  let db: SampleDatabase;
  let pg: PGlite;

  beforeEach(async () => {
    ({ db, pg } = await makeTestDb());
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (!pg.closed) await pg.close();
  });

  test("has no closing date until one is set", async () => {
    expect(await WaitlistSettingsService.closesAt(db)).toBeNull();
  });

  test("sets, moves and removes the date in one row", async () => {
    expect(await WaitlistSettingsService.setClosesAt(db, CLOSES_AT, NOW)).toEqual({ ok: true });
    expect(await WaitlistSettingsService.closesAt(db)).toEqual(CLOSES_AT);

    const later = new Date("2027-01-20T16:59:00Z");
    await WaitlistSettingsService.setClosesAt(db, later, NOW);
    expect(await WaitlistSettingsService.closesAt(db)).toEqual(later);

    await WaitlistSettingsService.setClosesAt(db, null, NOW);
    expect(await WaitlistSettingsService.closesAt(db)).toBeNull();
    expect(await db.select().from(waitlistSettings)).toHaveLength(1);
  });

  test("refuses a date that has passed and keeps the stored one", async () => {
    await WaitlistSettingsService.setClosesAt(db, CLOSES_AT, NOW);

    expect(await WaitlistSettingsService.setClosesAt(db, NOW, NOW)).toMatchObject({ ok: false });
    expect(await WaitlistSettingsService.closesAt(db)).toEqual(CLOSES_AT);
  });

  test("a closed waitlist can be reopened with a later date", async () => {
    await WaitlistSettingsService.setClosesAt(db, CLOSES_AT, NOW);
    const afterClosing = new Date("2027-01-16T00:00:00Z");
    const extended = new Date("2027-01-18T16:59:00Z");

    expect(await WaitlistSettingsService.setClosesAt(db, extended, afterClosing)).toEqual({ ok: true });
    expect(await WaitlistSettingsService.closesAt(db)).toEqual(extended);
  });

  test("a database failure reads as no closing date", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await pg.close();

    expect(await WaitlistSettingsService.closesAtOrOpen(db)).toBeNull();
    expect(logged).toHaveBeenCalled();
  });
});
