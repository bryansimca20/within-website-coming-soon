import "server-only";

import { eq } from "drizzle-orm";

import { formatClosingLong, type IWaitlistDates } from "@/app/utils/waitlist-window";
import type { SampleDatabase } from "@/db/database";
import { waitlistSettings } from "@/db/schema";

/** The settings table holds exactly one row, under this id. */
const SETTINGS_ID = "waitlist";

const NO_DATES: IWaitlistDates = { closesAt: null, opensAt: null };

/** Outcome of changing one of the dates. */
export type SetWaitlistDateResult = { ok: true } | { ok: false; message: string };

/** The waitlist's own settings: when it stops taking signups, and when early access opens. */
export class WaitlistSettingsService {
  /** Both dates; null for each that isn't set. */
  static async dates(db: SampleDatabase): Promise<IWaitlistDates> {
    const [settings] = await db
      .select({ closesAt: waitlistSettings.closesAt, opensAt: waitlistSettings.opensAt })
      .from(waitlistSettings)
      .where(eq(waitlistSettings.id, SETTINGS_ID))
      .limit(1);

    return settings ?? NO_DATES;
  }

  /** When early access opens, or null while it has no date. */
  static async opensAt(db: SampleDatabase): Promise<Date | null> {
    return (await WaitlistSettingsService.dates(db)).opensAt;
  }

  /** Both dates for public pages and the signup. A database failure counts as no dates: a late signup costs less than a lost one. */
  static async datesOrNone(db: SampleDatabase): Promise<IWaitlistDates> {
    try {
      return await WaitlistSettingsService.dates(db);
    } catch (error) {
      console.error("[waitlist] dates check failed", error);
      return NO_DATES;
    }
  }

  /**
   * Sets when the waitlist closes, or removes the date with null, which reopens a closed waitlist. Refuses a date that has
   * passed, and any change that would leave the waitlist open once early access is up.
   */
  static async setClosesAt(db: SampleDatabase, closesAt: Date | null, now: Date): Promise<SetWaitlistDateResult> {
    const { opensAt } = await WaitlistSettingsService.dates(db);
    if (closesAt !== null && closesAt.getTime() <= now.getTime()) {
      return { ok: false, message: "Pick a date and time that hasn't passed." };
    }
    if (closesAt === null && opensAt !== null) {
      return { ok: false, message: "Early access has an opening date. Remove that one first." };
    }
    if (closesAt !== null && opensAt !== null && closesAt.getTime() > opensAt.getTime()) {
      return { ok: false, message: `The waitlist has to close before early access opens on ${formatClosingLong(opensAt)}. Move the opening first.` };
    }
    await WaitlistSettingsService.save(db, { closesAt, opensAt }, now);

    return { ok: true };
  }

  /** Sets when early access opens, or removes the date with null. Refuses a date that has passed or comes before the waitlist closes. */
  static async setOpensAt(db: SampleDatabase, opensAt: Date | null, now: Date): Promise<SetWaitlistDateResult> {
    const { closesAt } = await WaitlistSettingsService.dates(db);
    if (opensAt !== null && opensAt.getTime() <= now.getTime()) {
      return { ok: false, message: "Pick a date and time that hasn't passed." };
    }
    if (opensAt !== null && closesAt === null) {
      return { ok: false, message: "Set when the waitlist closes first." };
    }
    if (opensAt !== null && closesAt !== null && opensAt.getTime() < closesAt.getTime()) {
      return { ok: false, message: `Early access can't open before the waitlist closes on ${formatClosingLong(closesAt)}.` };
    }
    await WaitlistSettingsService.save(db, { closesAt, opensAt }, now);

    return { ok: true };
  }

  /** Writes both dates: Postgres checks the inserted row before it looks at the conflict, so half a row would be refused. */
  private static async save(db: SampleDatabase, dates: IWaitlistDates, now: Date): Promise<void> {
    await db
      .insert(waitlistSettings)
      .values({ id: SETTINGS_ID, ...dates, updatedAt: now })
      .onConflictDoUpdate({ target: waitlistSettings.id, set: { ...dates, updatedAt: now } });
  }
}
