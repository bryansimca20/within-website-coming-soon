import { formatClosingLong, type IWaitlistDates, isWaitlistClosed, secondsUntil, toJakartaInputValue } from "@/app/utils/waitlist-window";
import { cn } from "@/lib/utils";

import { AdminWaitlistDate } from "./AdminWaitlistDate";

const DAY_SECONDS = 86_400;

/** From this many days before the closing, a missing early access date turns red. */
const URGENT_DAYS = 7;

interface AdminWaitlistDatesProps {
  dates: IWaitlistDates;
  now: Date;
}

/** The waitlist's two dates, in the order they happen, with a warning while early access has none. */
export function AdminWaitlistDates({ dates: { closesAt, opensAt }, now }: AdminWaitlistDatesProps) {
  const isClosed = isWaitlistClosed(closesAt, now);
  const isOpened = opensAt !== null && now.getTime() >= opensAt.getTime();

  return (
    <div className="flex flex-col gap-4">
      <AdminWaitlistDate kind="closing" value={closesAt === null ? null : toJakartaInputValue(closesAt)} hasPassed={isClosed}>
        {closesAt === null ? (
          <p className="m-0 text-sm text-wi-ink-500">No date yet. The waitlist stays open, and the homepage shows no countdown.</p>
        ) : (
          <StoredDate date={closesAt} note={isClosed ? "Nobody can join any more." : "Nobody can join after that."} />
        )}
      </AdminWaitlistDate>
      <AdminWaitlistDate kind="opening" value={opensAt === null ? null : toJakartaInputValue(opensAt)} hasPassed={isOpened}>
        {opensAt === null ? <MissingOpening closesAt={closesAt} now={now} /> : <StoredDate date={opensAt} note={isOpened ? "That time has passed." : "The homepage says so."} />}
      </AdminWaitlistDate>
    </div>
  );
}

function StoredDate({ date, note }: { date: Date; note: string }) {
  return (
    <p className="m-0 text-sm text-wi-ink-500">
      <span className="font-medium text-wi-black">{formatClosingLong(date)}</span>. {note}
    </p>
  );
}

/** Early access has no date. Harmless at first, urgent in the last week, overdue once the waitlist has closed. */
function MissingOpening({ closesAt, now }: { closesAt: Date | null; now: Date }) {
  if (closesAt === null) {
    return <p className="m-0 text-sm text-wi-ink-500">No date yet. Set when the waitlist closes first.</p>;
  }
  const secondsLeft = secondsUntil(closesAt, now);
  const daysLeft = Math.ceil(secondsLeft / DAY_SECONDS);
  const isUrgent = daysLeft <= URGENT_DAYS;

  return (
    <p className={cn("m-0 mt-1 rounded-lg px-3 py-2 text-sm text-wi-black", isUrgent ? "bg-wi-error/10" : "bg-flavor-orange/15")}>
      <span className="font-medium">Date missing.</span>{" "}
      {secondsLeft === 0
        ? "The waitlist has closed, and nobody on it knows when early access opens. Set the date now."
        : daysLeft === 1
          ? "The waitlist closes within a day, so set this now."
          : `The waitlist closes in ${daysLeft} days, so set this before then.`}
    </p>
  );
}
