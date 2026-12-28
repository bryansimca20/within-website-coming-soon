"use client";

import { useRef, useState } from "react";

import type { IWaitlistWindow } from "@/app/utils/waitlist-window";
import { useWaitlistClosed } from "@/hooks/use-waitlist-closed";
import { cn } from "@/lib/utils";

import { WaitlistCountdown } from "./WaitlistCountdown";
import { WaitlistCta } from "./WaitlistCta";
import { WaitlistFeatureDialog } from "./WaitlistFeatureDialog";
import { WaitlistHeader } from "./WaitlistHeader";
import { WaitlistJoinedDialog } from "./WaitlistJoinedDialog";
import { WaitlistOrbit } from "./WaitlistOrbit";
import { WaitlistSheet } from "./WaitlistSheet";
import { trackWaitlistEvent, WaitlistEvent } from "./utils/waitlist-analytics";
import { formatEarlyAccess, WAITLIST_COPY, WAITLIST_FEATURES, type WaitlistFeatureId } from "./utils/waitlist-copy";

/** The orange button's id, so the skip link can land on it. */
const WAITLIST_CTA_ID = "join";

interface WaitlistPageProps {
  /** True while a sample batch takes requests; shows the "Claim your samples" button until the waitlist has a closing date. */
  isSampleBatchOpen: boolean;
  /** When the waitlist closes and early access opens; after the closing, the button gives way to the closed notice. */
  waitlistWindow: IWaitlistWindow;
}

/** The whole coming-soon page: one viewport, no scrolling, whose only job is the waitlist. */
export function WaitlistPage({ isSampleBatchOpen, waitlistWindow }: WaitlistPageProps) {
  const [feature, setFeature] = useState(WAITLIST_FEATURES[0]);
  const [isFeatureOpen, setIsFeatureOpen] = useState(false);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [isJoined, setIsJoined] = useState(false);
  const [isJoinedOpen, setIsJoinedOpen] = useState(false);
  const [firstName, setFirstName] = useState("");
  // Someone who joined in this visit keeps their "You are on the list" button past the closing date.
  const hasPassed = useWaitlistClosed(waitlistWindow);
  const isClosed = hasPassed && !isJoined;
  const { closesAt } = waitlistWindow;
  const earlyAccessDates = formatEarlyAccess(waitlistWindow);
  // The page never scrolls, so laptop windows under 680px tall tighten up to keep the button in view.
  const isCountingDown = closesAt !== null && !hasPassed;
  const featureTriggerRef = useRef<HTMLButtonElement | null>(null);
  const ctaRef = useRef<HTMLButtonElement | null>(null);

  function openFeature(id: WaitlistFeatureId, trigger: HTMLButtonElement) {
    const nextFeature = WAITLIST_FEATURES.find((candidate) => candidate.id === id);
    if (nextFeature === undefined) {
      return;
    }

    featureTriggerRef.current = trigger;
    setFeature(nextFeature);
    setIsFeatureOpen(true);
    trackWaitlistEvent(WaitlistEvent.FeatureOpened, { feature: id });
  }

  /** Before joining the button opens the form; after, it reopens the confirmation. */
  function openFromCta(trigger: HTMLButtonElement) {
    ctaRef.current = trigger;
    setIsFeatureOpen(false);
    if (isJoined) {
      setIsJoinedOpen(true);
    } else {
      setIsSheetOpen(true);
    }
    trackWaitlistEvent(WaitlistEvent.CtaClicked);
  }

  /** The sheet leaves and the confirmation lands in the same beat; the button stamps itself behind the scrim. */
  function handleJoined(name: string) {
    setFirstName(name);
    setIsJoined(true);
    setIsSheetOpen(false);
    setIsJoinedOpen(true);
  }

  /** "Edit my details": back to the form with the values intact, and the button back to its resting state. */
  function handleEdit() {
    setIsJoinedOpen(false);
    setIsJoined(false);
    setIsSheetOpen(true);
  }

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-white px-4 pb-4 font-brand text-brand-ink desk:p-0">
      <a
        href={`#${WAITLIST_CTA_ID}`}
        // not-sr-only resets padding to 0, so the padding lives on the focus variant too.
        className="sr-only bg-brand-ink text-sm leading-5 font-semibold text-brand-mist focus-visible:not-sr-only focus-visible:fixed focus-visible:top-3 focus-visible:left-4 focus-visible:z-50 focus-visible:px-4 focus-visible:py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink desk:focus-visible:left-12"
      >
        {isClosed ? WAITLIST_COPY.closed.skipTo : WAITLIST_COPY.skipToCta}
      </a>
      <WaitlistHeader />
      {/* Phone stacks headline, sachet, button. Desktop is two columns, copy centred beside the sachet.
          Entrances are CSS, so they start at first paint rather than after hydration. */}
      <main
        className={cn(
          "flex min-h-0 flex-1 flex-col desk:grid desk:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] desk:grid-rows-[1fr_auto_auto_1fr] desk:gap-x-16 desk:px-12 desk:pt-10 desk:pb-12",
          isCountingDown && "desk:[@media(max-height:679px)]:pt-6 desk:[@media(max-height:679px)]:pb-6"
        )}
      >
        <div
          className={cn(
            "flex flex-none flex-col gap-2 pt-[18px] pb-1 desk:col-start-1 desk:row-start-2 desk:gap-6 desk:p-0",
            isCountingDown && "desk:[@media(max-height:679px)]:gap-3"
          )}
        >
          <h1 className="m-0 animate-in text-[32px] leading-9 font-normal tracking-[-0.02em] ease-brand animation-duration-300 fade-in slide-in-from-bottom-2 motion-reduce:animate-none desk:text-[clamp(40px,min(4.45vw,7.1vh),64px)] desk:leading-none desk:tracking-[-0.03em] [@media(max-height:600px)]:text-[26px] [@media(max-height:600px)]:leading-[30px]">
            {WAITLIST_COPY.headline}
          </h1>
          {/* On very short phones the countdown leaves the orbit no room, so the product line gives way to it. */}
          <p
            className={cn(
              "m-0 animate-in text-sm leading-5 text-pretty ease-brand fill-mode-backwards animation-duration-300 fade-in slide-in-from-bottom-2 [--tw-animation-delay:50ms] motion-reduce:animate-none desk:text-[17px] desk:leading-7",
              closesAt !== null && "[@media(max-height:600px)_and_(max-width:899px)]:hidden"
            )}
          >
            {WAITLIST_COPY.subHeadline}
          </p>
          {/* Phones under 720px tall have room for the countdown alone; the form still gives the date. */}
          {!hasPassed && earlyAccessDates !== null && (
            <p className="m-0 animate-in text-sm leading-5 text-pretty ease-brand fill-mode-backwards animation-duration-300 fade-in slide-in-from-bottom-2 [--tw-animation-delay:50ms] motion-reduce:animate-none desk:text-[17px] desk:leading-7 [@media(max-height:719px)_and_(max-width:899px)]:hidden">
              <strong className="font-semibold">{WAITLIST_COPY.earlyAccess.lead}</strong> {earlyAccessDates}
            </p>
          )}
          {isCountingDown && (
            <WaitlistCountdown
              closesAt={closesAt}
              className="animate-in py-1.5 ease-brand fill-mode-backwards animation-duration-300 fade-in slide-in-from-bottom-2 [--tw-animation-delay:50ms] motion-reduce:animate-none desk:max-w-[460px] desk:py-3 desk:[@media(max-height:679px)]:py-2"
            />
          )}
        </div>
        <WaitlistOrbit
          onOpenFeature={openFeature}
          className="mt-2 desk:col-start-2 desk:row-span-4 desk:row-start-1 desk:mt-0"
        />
        <WaitlistCta
          id={WAITLIST_CTA_ID}
          isJoined={isJoined}
          isClosed={isClosed}
          waitlistWindow={waitlistWindow}
          // The samples button never shows next to the countdown, and stays away once the waitlist has closed.
          isSampleBatchOpen={isSampleBatchOpen && closesAt === null}
          onOpen={openFromCta}
          className={cn(
            "animate-in pt-6 ease-brand fill-mode-backwards animation-duration-300 fade-in slide-in-from-bottom-2 [--tw-animation-delay:100ms] motion-reduce:animate-none desk:col-start-1 desk:row-start-3 desk:max-w-[460px] desk:pt-12",
            isCountingDown && "desk:[@media(max-height:679px)]:pt-9"
          )}
        />
      </main>
      <WaitlistFeatureDialog
        feature={feature}
        isOpen={isFeatureOpen}
        onOpenChange={setIsFeatureOpen}
        triggerRef={featureTriggerRef}
      />
      <WaitlistSheet
        isOpen={isSheetOpen}
        onOpenChange={setIsSheetOpen}
        waitlistWindow={waitlistWindow}
        onJoined={handleJoined}
        triggerRef={ctaRef}
      />
      <WaitlistJoinedDialog
        isOpen={isJoinedOpen}
        onOpenChange={setIsJoinedOpen}
        waitlistWindow={waitlistWindow}
        firstName={firstName}
        onEdit={handleEdit}
        triggerRef={ctaRef}
      />
    </div>
  );
}
