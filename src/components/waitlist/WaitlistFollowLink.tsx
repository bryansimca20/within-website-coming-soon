import { INSTAGRAM_HANDLE, INSTAGRAM_URL } from "@/lib/site";
import { cn } from "@/lib/utils";

import { WaitlistInstagramGlyph } from "./svg/WaitlistGlyphs";
import { WAITLIST_COPY } from "./utils/waitlist-copy";

interface WaitlistFollowLinkProps {
  id?: string;
  className?: string;
}

/** The ink "Follow @withinrecovery" button that takes the waitlist button's place once the list is closed. */
export function WaitlistFollowLink({ id, className }: WaitlistFollowLinkProps) {
  return (
    <a
      id={id}
      href={INSTAGRAM_URL}
      target="_blank"
      rel="noopener"
      className={cn(
        "flex h-14 w-full items-center justify-center gap-2.5 bg-brand-ink px-5 text-base font-semibold text-brand-mist no-underline transition-transform duration-150 ease-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink active:scale-[0.97] motion-reduce:transition-none",
        className
      )}
    >
      <WaitlistInstagramGlyph className="size-5" />
      <span>
        {WAITLIST_COPY.closed.follow}
        {INSTAGRAM_HANDLE}
      </span>
    </a>
  );
}
