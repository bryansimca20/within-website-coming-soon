import { cn } from "@/lib/utils";

import { percentOf } from "./utils/stats-format";

/** Light to dark for an ordered answer: less training reads lighter. */
const TONES = ["bg-wi-ink-300", "bg-wi-ink-500", "bg-wi-black"];

interface AdminStatsSplitProps {
  title: string;
  /** Answers in their natural order, lightest first. Three at most. */
  segments: { label: string; count: number }[];
  total: number;
}

/** One bar split by an ordered answer, with a key that lists each part, darkest first. */
export function AdminStatsSplit({ title, segments, total }: AdminStatsSplitProps) {
  const toned = segments.map((segment, index) => ({ ...segment, tone: TONES[index] ?? "bg-wi-black" }));

  return (
    <div className="flex flex-col gap-2.5">
      <p className="m-0 text-[13px] text-wi-ink-700">{title}</p>
      <div aria-hidden className="flex h-2 gap-0.5">
        {toned.filter((segment) => segment.count > 0).map((segment) => (
          <div key={segment.label} className={cn("h-full rounded-[3px]", segment.tone)} style={{ flexGrow: segment.count, flexBasis: 0 }} />
        ))}
        {total === 0 && <div className="h-full flex-1 rounded-[3px] bg-wi-mist" />}
      </div>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {[...toned].reverse().map((segment) => (
          <li key={segment.label} className="flex items-center gap-2 text-[13px] leading-[18px]">
            <span aria-hidden className={cn("size-2.5 shrink-0 rounded-[3px]", segment.tone)} />
            <span className="min-w-0 flex-1 text-wi-ink-700">{segment.label}</span>
            <span className="font-medium text-wi-black tabular-nums">{segment.count}</span>
            <span className="min-w-9 text-right text-wi-ink-500 tabular-nums">{percentOf(segment.count, total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
