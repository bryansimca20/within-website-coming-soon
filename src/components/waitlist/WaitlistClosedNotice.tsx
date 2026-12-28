import { WaitlistFollowLink } from "./WaitlistFollowLink";
import { WAITLIST_COPY } from "./utils/waitlist-copy";

interface WaitlistClosedNoticeProps {
  /** The Instagram link's id, the skip link's target. */
  linkId: string;
}

/** What the homepage shows in place of the waitlist button after the closing date. */
export function WaitlistClosedNotice({ linkId }: WaitlistClosedNoticeProps) {
  const { closed } = WAITLIST_COPY;

  return (
    <div className="flex flex-col gap-4 border-t border-brand-ink pt-4 desk:gap-6 desk:pt-6">
      <p className="m-0 text-sm leading-5 text-pretty desk:text-[17px] desk:leading-7">
        <strong className="font-semibold">{closed.title}</strong> {closed.body}
      </p>
      <WaitlistFollowLink id={linkId} className="desk:h-16 desk:text-lg" />
    </div>
  );
}
