"use client";

import { motion, type Variants } from "motion/react";

import type { IWaitlistWindow } from "@/app/utils/waitlist-window";
import { EASE } from "@/components/coming-soon/Reveal";
import { WaitlistArrowGlyph } from "@/components/waitlist/svg/WaitlistGlyphs";
import { useWaitlistClosed } from "@/hooks/use-waitlist-closed";
import { INSTAGRAM_HANDLE, INSTAGRAM_URL } from "@/lib/site";
import type { ISampleBatchShown } from "@/services/sample-request.service";

import { SampleBox3D } from "./SampleBox3D";
import { SampleWaitlistButton } from "./SampleWaitlistButton";
import { batchCopy, SAMPLE_COPY } from "./utils/sample-copy";

const { upcoming } = SAMPLE_COPY;

const cascade: Variants = { hidden: {}, shown: { transition: { staggerChildren: 0.05 } } };
const rise: Variants = {
  hidden: { opacity: 0, y: 8 },
  shown: { opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE } },
};

interface SampleComingSoonProps {
  /** The coming-soon batch: its label appears on the page. */
  batch: ISampleBatchShown;
  waitlistWindow: IWaitlistWindow;
}

/** `/sample` before the batch opens: the intro's layout and spinning box, with the waitlist in place of the form. */
export function SampleComingSoon({ batch, waitlistWindow }: SampleComingSoonProps) {
  const isWaitlistClosed = useWaitlistClosed(waitlistWindow);
  const named = batchCopy(batch);

  return (
    <motion.div
      variants={cascade}
      initial="hidden"
      animate="shown"
      data-fill-screen
      className="-mb-12 flex flex-1 flex-col desk:mb-0 desk:grid desk:grid-cols-2 desk:grid-rows-[1fr_auto_auto_auto_auto_1fr] desk:gap-x-12"
    >
      <motion.p variants={rise} className="m-0 text-xs leading-4 font-bold tracking-[0.06em] text-brand-muted desk:col-start-2 desk:row-start-2">
        {named.label}
      </motion.p>
      <motion.h1
        variants={rise}
        className="mt-3 mb-0 text-[32px] leading-9 font-normal tracking-[-0.02em] text-balance desk:col-start-2 desk:row-start-3 desk:text-[48px] desk:leading-[52px]"
      >
        {upcoming.headline}
      </motion.h1>
      <motion.div
        variants={rise}
        className="mt-1 min-h-[168px] flex-1 [container-type:size] [--sample-box-w:clamp(34px,calc(100cqh/4.95),116px)] desk:col-start-1 desk:min-h-0 desk:[container-type:normal] desk:row-span-6 desk:row-start-1 desk:mt-0 desk:self-center desk:[--sample-box-w:116px]"
      >
        <SampleBox3D width="var(--sample-box-w)" speed={-14} />
      </motion.div>
      <motion.div
        variants={rise}
        className="flex flex-col gap-3 text-[17px] leading-[26px] text-pretty desk:col-start-2 desk:row-start-4 desk:mt-6 desk:max-w-[440px]"
      >
        <p className="m-0">{upcoming.why}</p>
        <p className="m-0">{isWaitlistClosed ? upcoming.whenWaitlistClosed : upcoming.when}</p>
      </motion.div>
      <motion.div
        variants={rise}
        className="sticky bottom-0 -mx-4 mt-4 bg-linear-to-b from-white/0 to-white to-[18px] px-4 pt-[22px] pb-[max(16px,env(safe-area-inset-bottom))] desk:static desk:col-start-2 desk:row-start-5 desk:mx-0 desk:mt-8 desk:max-w-[440px] desk:bg-none desk:p-0"
      >
        <SampleWaitlistButton
          waitlistWindow={waitlistWindow}
          className="flex h-14 w-full cursor-pointer items-center justify-between bg-brand-ink px-5 text-base font-semibold text-brand-mist no-underline transition-transform duration-150 ease-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink active:scale-[0.97] motion-reduce:transition-none"
        >
          <span>{upcoming.cta}</span>
          <WaitlistArrowGlyph />
        </SampleWaitlistButton>
        {!isWaitlistClosed && (
          <p className="mt-2.5 mb-0 text-center text-[13px] leading-[18px] text-brand-muted desk:text-left">
            {upcoming.notePrefix}
            <a href={INSTAGRAM_URL} target="_blank" rel="noopener" className="text-brand-ink underline">
              {INSTAGRAM_HANDLE}
            </a>
            .
          </p>
        )}
      </motion.div>
    </motion.div>
  );
}
