import Image from "next/image";
import Link from "next/link";
import type { MouseEvent } from "react";

import type { IWaitlistWindow } from "@/app/utils/waitlist-window";
import { cn } from "@/lib/utils";

import { WaitlistClosedNotice } from "./WaitlistClosedNotice";
import { WaitlistArrowGlyph, WaitlistCheckGlyph } from "./svg/WaitlistGlyphs";
import { WAITLIST_COPY } from "./utils/waitlist-copy";

interface WaitlistCtaProps {
  /** The button's id, the skip link's target. */
  id: string;
  /** True once the visitor has signed up; ink stamps over the orange and the arrow becomes a check. */
  isJoined: boolean;
  /** True once the closing date has passed; the closed notice takes the button's place. */
  isClosed: boolean;
  /** The dates the closed notice speaks about. */
  waitlistWindow: IWaitlistWindow;
  /** True while a sample batch takes requests; shows the ink link to `/sample` under the button. */
  isSampleBatchOpen: boolean;
  /** Opens the waitlist sheet, or the confirmation once joined; receives the button so focus can return to it. */
  onOpen: (trigger: HTMLButtonElement) => void;
  className?: string;
}

/**
 * The one orange call to action on the page. Joining plays once: the label blur-crossfades, an ink
 * layer wipes in from the left carrying the new label, and a check draws itself as the wipe lands.
 * Leaving the joined state (editing details) reverses in a plain 150ms.
 */
export function WaitlistCta({ id, isJoined, isClosed, waitlistWindow, isSampleBatchOpen, onOpen, className }: WaitlistCtaProps) {
  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    onOpen(event.currentTarget);
  }

  return (
    <div className={cn("flex flex-none flex-col", className)}>
      {isClosed ? (
        <WaitlistClosedNotice linkId={id} waitlistWindow={waitlistWindow} />
      ) : (
        <>
          {/* Offer strip fused to the top of the button; the bottle breaks out above it. Multiply drops the render's white ground;
              `isolate` keeps that blend inside the strip, or fractional-scale screens fringe its edges with the button's orange. */}
          <div className="isolate flex h-10 justify-center bg-brand-mist px-4 desk:h-12">
            <div className="relative flex min-w-0 items-center pl-10 desk:pl-12">
              <Image
                src="/waitlist/bottle-still.webp"
                alt=""
                width={840}
                height={1280}
                className="absolute bottom-0 -left-1 h-16 w-auto mix-blend-multiply desk:h-[76px]"
              />
              <p className="m-0 truncate text-xs leading-4 font-bold tracking-[0.06em] desk:text-sm">
                {WAITLIST_COPY.ctaOffer}
              </p>
            </div>
          </div>
          <button
            id={id}
            type="button"
            aria-haspopup="dialog"
            aria-label={isJoined ? WAITLIST_COPY.ctaJoined : WAITLIST_COPY.cta}
            data-joined={isJoined ? "" : undefined}
            onClick={handleClick}
            className="group relative block h-14 w-full cursor-pointer overflow-hidden bg-flavor-orange text-base font-semibold text-brand-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink transition-transform duration-150 ease-brand active:scale-[0.97] motion-reduce:transition-none desk:h-16 desk:text-lg"
          >
            {/* Orange layer: the resting button. Its label crossfades so the ink wipe reveals the same words.
                Visibility trails each fade so text that is faded or wiped away is gone for assistive tech too. */}
            <span
              aria-hidden
              className="absolute inset-0 flex items-center justify-center gap-3 px-5 transition-[visibility] duration-[480ms] group-data-joined:invisible motion-reduce:transition-none desk:px-6"
            >
              <span className="grid">
                <span className="col-start-1 row-start-1 whitespace-nowrap transition-[opacity,filter] duration-[180ms] ease-brand group-data-joined:opacity-0 group-data-joined:blur-[2px]">
                  {WAITLIST_COPY.cta}
                </span>
                {/* Joined: inherits the layer's visibility, so it goes once the ink wipe has covered it. */}
                <span className="invisible col-start-1 row-start-1 whitespace-nowrap opacity-0 blur-[2px] transition-[opacity,filter,visibility] duration-[180ms] ease-brand group-data-joined:opacity-100 group-data-joined:blur-none group-data-joined:[visibility:inherit]">
                  {WAITLIST_COPY.ctaJoined}
                </span>
              </span>
              <WaitlistArrowGlyph className="transition-[opacity,translate] duration-[160ms] ease-brand group-hover:translate-x-1 group-data-joined:translate-x-1 group-data-joined:opacity-0 motion-reduce:transition-none" />
            </span>
            {/* Hover: an ink rule draws along the bottom edge, the first stroke of the stamp that joining completes. */}
            <span
              aria-hidden
              className="absolute inset-x-0 bottom-0 h-1 origin-left scale-x-0 bg-brand-ink transition-transform duration-200 ease-brand group-hover:scale-x-100 motion-reduce:transition-none"
            />
            {/* Ink layer: clipped to nothing until joined, then wiped open left to right. */}
            <span
              aria-hidden
              className="invisible absolute inset-0 flex items-center justify-center gap-3 bg-brand-ink px-5 text-brand-mist transition-[clip-path,visibility] duration-150 ease-brand [clip-path:inset(0_100%_0_0)] group-data-joined:visible group-data-joined:duration-[480ms] group-data-joined:[clip-path:inset(0_0_0_0)] motion-reduce:transition-none desk:px-6"
            >
              <span className="whitespace-nowrap">{WAITLIST_COPY.ctaJoined}</span>
              <WaitlistCheckGlyph pathClassName="transition-[stroke-dashoffset] duration-[260ms] delay-[260ms] ease-brand [stroke-dasharray:1] [stroke-dashoffset:1] group-data-joined:[stroke-dashoffset:0] motion-reduce:transition-none" />
            </span>
          </button>
        </>
      )}
      {/* Second way in, in ink so the orange stays the waitlist's alone. */}
      {isSampleBatchOpen && (
        <Link
          href="/sample"
          className="group mt-2 flex h-14 w-full items-center justify-center gap-3 bg-brand-ink px-5 text-base font-semibold text-brand-mist no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink transition-transform duration-150 ease-brand active:scale-[0.97] motion-reduce:transition-none desk:mt-3 desk:h-16 desk:px-6 desk:text-lg"
        >
          {WAITLIST_COPY.claimSamples}
          <WaitlistArrowGlyph className="transition-transform duration-[160ms] ease-brand group-hover:translate-x-1 motion-reduce:transition-none" />
        </Link>
      )}
    </div>
  );
}
