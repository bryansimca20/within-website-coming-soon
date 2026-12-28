import "server-only";

import { eq } from "drizzle-orm";

import type { SampleDatabase } from "@/db/database";
import { waitlistSettings } from "@/db/schema";

/** The settings table holds exactly one row, under this id. */
const SETTINGS_ID = "waitlist";

/** Outcome of changing the closing date. */
export type SetClosesAtResult = { ok: true } | { ok: false; message: string };

/** The waitlist's own settings: when it stops taking signups. */
export class WaitlistSettingsService {
  /** The closing date, or null while none is set. */
  static async closesAt(db: SampleDatabase): Promise<Date | null> {
    const [settings] = await db.select({ closesAt: waitlistSettings.closesAt }).from(waitlistSettings).where(eq(waitlistSettings.id, SETTINGS_ID)).limit(1);

    return settings?.closesAt ?? null;
  }

  /** The closing date for public pages and the signup. A database failure counts as no date: a late signup costs less than a lost one. */
  static async closesAtOrOpen(db: SampleDatabase): Promise<Date | null> {
    try {
      return await WaitlistSettingsService.closesAt(db);
    } catch (error) {
      console.error("[waitlist] closing date check failed", error);
      return null;
    }
  }

  /** Sets the closing date, or removes it with null, which reopens a closed waitlist. A date that has passed is refused. */
  static async setClosesAt(db: SampleDatabase, closesAt: Date | null, now: Date): Promise<SetClosesAtResult> {
    if (closesAt !== null && closesAt.getTime() <= now.getTime()) {
      return { ok: false, message: "Pick a date and time that hasn't passed." };
    }
    await db
      .insert(waitlistSettings)
      .values({ id: SETTINGS_ID, closesAt, updatedAt: now })
      .onConflictDoUpdate({ target: waitlistSettings.id, set: { closesAt, updatedAt: now } });

    return { ok: true };
  }
}
