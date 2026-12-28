/** Jakarta keeps UTC+7 all year, so a fixed offset is exact. */
const JAKARTA_OFFSET = "+07:00";
const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;

/** What a `datetime-local` input sends: "2027-01-15T23:59", with seconds in some browsers. */
const LOCAL_DATE_TIME = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::\d{2}(?:\.\d{1,3})?)?$/;

const LONG_DATE = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", weekday: "long", day: "numeric", month: "long", year: "numeric" });
const SHORT_DATE = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", day: "numeric", month: "long" });
const TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });

/** When the waitlist stops taking signups, as plain data a server page hands to client components. */
export interface IWaitlistWindow {
  /** ISO instant, or null while no closing date is set (the waitlist stays open). */
  closesAt: string | null;
  /** Whether it had closed when the server rendered the page. */
  isClosed: boolean;
}

/** The waitlist is closed from the closing minute on. With no date it never closes. */
export function isWaitlistClosed(closesAt: Date | null, now: Date): boolean {
  return closesAt !== null && now.getTime() >= closesAt.getTime();
}

/** Packs the stored closing date for the pages that show the waitlist. */
export function toWaitlistWindow(closesAt: Date | null, now: Date): IWaitlistWindow {
  return { closesAt: closesAt?.toISOString() ?? null, isClosed: isWaitlistClosed(closesAt, now) };
}

/** "2027-01-15T23:59" in Jakarta time, for a `datetime-local` input. */
export function toJakartaInputValue(date: Date): string {
  return new Date(date.getTime() + JAKARTA_OFFSET_MS).toISOString().slice(0, 16);
}

/** Reads a `datetime-local` value as Jakarta time; null for anything that is not a real date and time. */
export function parseJakartaInputValue(value: string): Date | null {
  const minute = LOCAL_DATE_TIME.exec(value.trim())?.[1];
  if (minute === undefined) {
    return null;
  }

  const date = new Date(`${minute}:00${JAKARTA_OFFSET}`);

  // Date rolls 30 February over to March, so the value has to survive the round trip.
  return Number.isNaN(date.getTime()) || toJakartaInputValue(date) !== minute ? null : date;
}

/** "15 January, 23:59 WIB", for visitors. */
export function formatClosingShort(date: Date): string {
  return `${SHORT_DATE.format(date)}, ${TIME.format(date)} WIB`;
}

/** "Friday 15 January 2027, 23:59 WIB", for the founder. */
export function formatClosingLong(date: Date): string {
  return `${LONG_DATE.format(date).replace(",", "")}, ${TIME.format(date)} WIB`;
}
