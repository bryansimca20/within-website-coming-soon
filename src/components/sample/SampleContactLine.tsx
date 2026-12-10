import { INSTAGRAM_HANDLE, INSTAGRAM_URL } from "@/lib/site";
import { cn } from "@/lib/utils";

import { SAMPLE_COPY } from "./utils/sample-copy";

interface SampleContactLineProps {
  className?: string;
}

/** The way out of a dead end: a person to message on Instagram. */
export function SampleContactLine({ className }: SampleContactLineProps) {
  return (
    <p className={cn("m-0 text-[13px] leading-[18px] text-brand-muted", className)}>
      {SAMPLE_COPY.contact.before}
      <a href={INSTAGRAM_URL} target="_blank" rel="noopener" className="text-brand-ink underline">
        {INSTAGRAM_HANDLE}
      </a>
      {SAMPLE_COPY.contact.after}
    </p>
  );
}
