"use client";

import { splitCountdown } from "@/app/utils/waitlist-window";
import { useWaitlistCountdown } from "@/hooks/use-waitlist-countdown";
import { cn } from "@/lib/utils";

import { formatClosesOn, WAITLIST_COPY } from "./utils/waitlist-copy";

interface WaitlistCountdownProps {
  /** When the waitlist closes and early access opens (ISO). */
  closesAt: string;
  className?: string;
}

/** The time left to join, ticking once a second. Screen readers get the date once instead of every tick. */
export function WaitlistCountdown({ closesAt, className }: WaitlistCountdownProps) {
  const secondsLeft = useWaitlistCountdown(closesAt);
  const parts = splitCountdown(secondsLeft ?? 0);

  return (
    <div role="timer" className={cn("flex items-baseline justify-between gap-3 border-y border-brand-ink [@media(max-height:600px)_and_(max-width:899px)]:border-b-0", className)}>
      <span className="sr-only">{formatClosesOn(closesAt)}</span>
      <span aria-hidden className="text-xs leading-4 font-bold tracking-[0.06em] whitespace-nowrap max-[359px]:text-[11px]">
        {WAITLIST_COPY.countdown.label}
      </span>
      {/* Hidden until the browser knows the time, so nothing shifts when the digits arrive. */}
      <span aria-hidden className={cn("flex items-baseline gap-2 whitespace-nowrap tabular-nums max-[359px]:gap-1.5 desk:gap-3", secondsLeft === null && "invisible")}>
        {parts.map(({ unit, value }) => (
          <span key={unit} className="text-xl leading-6 tracking-[-0.02em] max-[359px]:text-base desk:text-[32px] desk:leading-9">
            {value}
            <span className="ml-0.5 text-sm tracking-normal text-brand-muted max-[359px]:text-xs desk:text-base">{WAITLIST_COPY.countdown.units[unit]}</span>
          </span>
        ))}
      </span>
    </div>
  );
}
