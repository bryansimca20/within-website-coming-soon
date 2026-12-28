import type { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { SampleDatabase } from "@/db/database";
import { waitlistSettings } from "@/db/schema";

import { makeTestDb } from "../../test/sample-db";
import { WaitlistSettingsService } from "./waitlist-settings.service";

const NOW = new Date("2027-01-01T03:00:00Z");
const CLOSES_AT = new Date("2027-01-15T16:59:00Z");
const OPENS_AT = new Date("2027-01-18T03:00:00Z");
const REFUSED = { ok: false, message: expect.any(String) };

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

  test("starts with the waitlist closing on 15 January 2027, 23:59 in Jakarta, and no early access date", async () => {
    expect(await WaitlistSettingsService.dates(db)).toEqual({ closesAt: CLOSES_AT, opensAt: null });
    expect(await WaitlistSettingsService.opensAt(db)).toBeNull();
  });

  test("has no dates without a row", async () => {
    await db.delete(waitlistSettings);

    expect(await WaitlistSettingsService.dates(db)).toEqual({ closesAt: null, opensAt: null });
    expect(await WaitlistSettingsService.setClosesAt(db, CLOSES_AT, NOW)).toEqual({ ok: true });
    expect(await WaitlistSettingsService.dates(db)).toEqual({ closesAt: CLOSES_AT, opensAt: null });
  });

  test("sets, moves and removes each date without touching the other", async () => {
    const later = new Date("2027-01-17T16:59:00Z");

    expect(await WaitlistSettingsService.setOpensAt(db, OPENS_AT, NOW)).toEqual({ ok: true });
    expect(await WaitlistSettingsService.setClosesAt(db, later, NOW)).toEqual({ ok: true });
    expect(await WaitlistSettingsService.dates(db)).toEqual({ closesAt: later, opensAt: OPENS_AT });

    expect(await WaitlistSettingsService.setOpensAt(db, null, NOW)).toEqual({ ok: true });
    expect(await WaitlistSettingsService.dates(db)).toEqual({ closesAt: later, opensAt: null });

    expect(await WaitlistSettingsService.setClosesAt(db, null, NOW)).toEqual({ ok: true });
    expect(await WaitlistSettingsService.dates(db)).toEqual({ closesAt: null, opensAt: null });
    expect(await db.select().from(waitlistSettings)).toHaveLength(1);
  });

  test("refuses a date that has passed and keeps the stored ones", async () => {
    await WaitlistSettingsService.setOpensAt(db, OPENS_AT, NOW);

    expect(await WaitlistSettingsService.setClosesAt(db, NOW, NOW)).toEqual(REFUSED);
    expect(await WaitlistSettingsService.setOpensAt(db, NOW, NOW)).toEqual(REFUSED);
    expect(await WaitlistSettingsService.dates(db)).toEqual({ closesAt: CLOSES_AT, opensAt: OPENS_AT });
  });

  test("early access can't open before the waitlist closes, only from that moment on", async () => {
    expect(await WaitlistSettingsService.setOpensAt(db, new Date(CLOSES_AT.getTime() - 60_000), NOW)).toEqual({
      ok: false,
      message: "Early access can't open before the waitlist closes on Friday 15 January 2027, 23:59 WIB.",
    });
    expect(await WaitlistSettingsService.setOpensAt(db, CLOSES_AT, NOW)).toEqual({ ok: true });
  });

  test("early access can't get a date while the waitlist has none", async () => {
    await WaitlistSettingsService.setClosesAt(db, null, NOW);

    expect(await WaitlistSettingsService.setOpensAt(db, OPENS_AT, NOW)).toEqual(REFUSED);
  });

  test("the closing can't move past the opening, or go while there is one", async () => {
    await WaitlistSettingsService.setOpensAt(db, OPENS_AT, NOW);

    expect(await WaitlistSettingsService.setClosesAt(db, new Date(OPENS_AT.getTime() + 60_000), NOW)).toEqual(REFUSED);
    expect(await WaitlistSettingsService.setClosesAt(db, null, NOW)).toEqual(REFUSED);
    expect(await WaitlistSettingsService.dates(db)).toEqual({ closesAt: CLOSES_AT, opensAt: OPENS_AT });
  });

  test("the database refuses an opening before the closing too", async () => {
    await expect(db.update(waitlistSettings).set({ opensAt: NOW })).rejects.toThrow();
    await expect(db.update(waitlistSettings).set({ closesAt: null, opensAt: OPENS_AT })).rejects.toThrow();
  });

  test("a closed waitlist can be reopened with a later date, and can still get its early access date", async () => {
    const afterClosing = new Date("2027-01-16T00:00:00Z");
    const extended = new Date("2027-01-17T16:59:00Z");

    expect(await WaitlistSettingsService.setOpensAt(db, OPENS_AT, afterClosing)).toEqual({ ok: true });
    expect(await WaitlistSettingsService.setClosesAt(db, extended, afterClosing)).toEqual({ ok: true });
    expect(await WaitlistSettingsService.dates(db)).toEqual({ closesAt: extended, opensAt: OPENS_AT });
  });

  test("a database failure reads as no dates", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await pg.close();

    expect(await WaitlistSettingsService.datesOrNone(db)).toEqual({ closesAt: null, opensAt: null });
    expect(logged).toHaveBeenCalled();
  });
});
