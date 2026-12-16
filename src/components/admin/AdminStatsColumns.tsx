import { cn } from "@/lib/utils";

/** Tallest column in pixels; every column is a share of it. */
const MAX_HEIGHT = 140;

/** One column: `share` is its height from 0 to 1; `empty` draws a flat line for "Not yet". */
export interface IStatsColumn {
  label: string;
  value: string;
  share: number;
  tone: "ink" | "soft" | "empty";
}

interface AdminStatsColumnsProps {
  columns: IStatsColumn[];
}

/** Vertical columns on one baseline, each labelled with its value above and its name below. */
export function AdminStatsColumns({ columns }: AdminStatsColumnsProps) {
  return (
    <div className="flex items-end gap-2 sm:gap-2.5">
      {columns.map((column) => (
        <div key={column.label} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
          <span className={cn("text-xs font-medium tabular-nums", column.tone === "empty" ? "text-wi-ink-300" : "text-wi-black")}>{column.value}</span>
          <div
            aria-hidden
            className={cn("w-full rounded-t-[4px]", column.tone === "ink" && "bg-wi-black", column.tone === "soft" && "bg-wi-ink-300", column.tone === "empty" && "bg-transparent")}
            style={{ height: `${column.tone === "empty" || column.share <= 0 ? 0 : Math.max(2, Math.round(Math.min(1, column.share) * MAX_HEIGHT))}px` }}
          />
          <div aria-hidden className="h-px w-full bg-wi-line-strong" />
          {/* Room for two lines, so a one-line label does not drop its column below the shared baseline. */}
          <span className="min-h-8 text-center text-xs leading-4 text-wi-ink-500">{column.label}</span>
        </div>
      ))}
    </div>
  );
}
