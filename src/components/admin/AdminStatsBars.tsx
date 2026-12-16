import { cn } from "@/lib/utils";

/** One answer: its label, the numbers to read, and one bar per series (two for hoped next to felt). */
export interface IStatsBar {
  label: string;
  primary: string;
  secondary?: string;
  fills: { share: number; tone: "ink" | "soft" }[];
}

interface AdminStatsBarsProps {
  rows: IStatsBar[];
}

/** A list of horizontal bars. The numbers are text; the bars only repeat them, so they are hidden from screen readers. */
export function AdminStatsBars({ rows }: AdminStatsBarsProps) {
  return (
    <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
      {rows.map((row) => (
        <li key={row.label} className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3 text-[13px] leading-[18px]">
            <span className="min-w-0 break-words text-wi-ink-700">{row.label}</span>
            <span className="flex shrink-0 gap-2 tabular-nums">
              <span className="font-medium text-wi-black">{row.primary}</span>
              {row.secondary !== undefined && <span className="min-w-9 text-right text-wi-ink-500">{row.secondary}</span>}
            </span>
          </div>
          {row.fills.map((fill, index) => (
            <div key={index} aria-hidden className="h-1.5 overflow-hidden rounded-full bg-wi-mist">
              <div className={cn("h-full rounded-full", fill.tone === "soft" ? "bg-wi-ink-300" : "bg-wi-black")} style={{ width: `${Math.round(Math.min(1, Math.max(0, fill.share)) * 100)}%` }} />
            </div>
          ))}
        </li>
      ))}
    </ul>
  );
}
