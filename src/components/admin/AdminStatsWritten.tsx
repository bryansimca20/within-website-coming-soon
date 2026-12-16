import { CaretDown } from "@phosphor-icons/react/ssr";

import type { ITextAnswers } from "@/app/utils/sample-stats";

import { countOf } from "./utils/stats-format";

interface AdminStatsWrittenProps {
  answers: ITextAnswers;
  /** What the list holds, shown on the closed line before the number of people. */
  label: string;
}

/** A closed list of what people typed, each answer once with how many wrote it. Renders nothing when nobody wrote anything. */
export function AdminStatsWritten({ answers, label }: AdminStatsWrittenProps) {
  if (answers.answered === 0) return null;

  return (
    <details className="group rounded-[calc(var(--wi-radius-card)-6px)] bg-wi-paper-dim">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-[calc(var(--wi-radius-card)-6px)] px-3 py-2.5 text-[13px] text-wi-ink-700 outline-hidden focus-visible:ring-2 focus-visible:ring-wi-black/40 focus-visible:ring-offset-2 [&::-webkit-details-marker]:hidden">
        <span>
          {label} <span className="text-wi-ink-500">({countOf(answers.answered, "person", "people")})</span>
        </span>
        <CaretDown aria-hidden className="size-3.5 shrink-0 text-wi-ink-500 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <ul className="m-0 flex list-none flex-col gap-2 px-3 pt-1 pb-3">
        {answers.groups.map((group) => (
          <li key={group.text.toLowerCase()} className="flex items-baseline justify-between gap-3 text-[13px] leading-[18px]">
            <span className="min-w-0 break-words text-wi-black">{group.text}</span>
            <span className="shrink-0 text-wi-ink-500 tabular-nums">{group.count}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
