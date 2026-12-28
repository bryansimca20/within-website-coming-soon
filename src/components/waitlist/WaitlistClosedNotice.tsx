import type { IWaitlistWindow } from "@/app/utils/waitlist-window";

import { WaitlistFollowLink } from "./WaitlistFollowLink";
import { formatClosedBody, WAITLIST_COPY } from "./utils/waitlist-copy";

interface WaitlistClosedNoticeProps {
  /** The Instagram link's id, the skip link's target. */
  linkId: string;
  waitlistWindow: IWaitlistWindow;
}

/** What the homepage shows in place of the waitlist button after the closing date. */
export function WaitlistClosedNotice({ linkId, waitlistWindow }: WaitlistClosedNoticeProps) {
  const { closed } = WAITLIST_COPY;

  return (
    <div className="flex flex-col gap-4 border-t border-brand-ink pt-4 desk:gap-6 desk:pt-6">
      <p className="m-0 text-sm leading-5 text-pretty desk:text-[17px] desk:leading-7">
        <strong className="font-semibold">{closed.title}</strong> {formatClosedBody(waitlistWindow)}
      </p>
      <WaitlistFollowLink id={linkId} className="desk:h-16 desk:text-lg" />
    </div>
  );
}
