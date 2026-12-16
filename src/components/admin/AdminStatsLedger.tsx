import Link from "next/link";

import type { ILedgerBox, LedgerState } from "@/app/utils/sample-stats";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

import { boxLabel } from "./utils/stats-format";

const STATE_LABEL: Record<LedgerState, string> = {
  holding: "Holding",
  paid: "Paid",
  shipped: "Shipped",
  delivered: "Delivered",
  checked_in: "Checked in",
  open: "Open",
};

/** Lighter to darker as a box moves on; a held box is a dashed outline, an open one a pale square. */
const STATE_LOOK: Record<LedgerState, string> = {
  holding: "border-[1.5px] border-dashed border-wi-ink-500 bg-wi-paper",
  paid: "bg-wi-ink-300",
  shipped: "bg-wi-ink-500",
  delivered: "bg-wi-ink-700",
  checked_in: "bg-wi-black",
  open: "bg-wi-paper-dim ring-1 ring-wi-line-strong ring-inset",
};

const LEGEND_ORDER: LedgerState[] = ["holding", "paid", "shipped", "delivered", "checked_in", "open"];

const SQUARE = "flex size-6 items-center justify-center rounded-[5px] sm:size-8 sm:rounded-[6px]";

interface AdminStatsLedgerProps {
  batchId: string;
  boxes: ILedgerBox[];
}

/** One square per box in a batch. A claimed square opens its request; open squares are plain. */
export function AdminStatsLedger({ batchId, boxes }: AdminStatsLedgerProps) {
  const counts = new Map<LedgerState, number>();
  for (const box of boxes) counts.set(box.state, (counts.get(box.state) ?? 0) + 1);

  return (
    <div className="flex flex-col gap-4">
      <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="Boxes">
        {boxes.map((box, index) => {
          const look = cn(SQUARE, STATE_LOOK[box.state]);
          const mark = box.state === "checked_in" ? <span aria-hidden className="size-1.5 rounded-full bg-wi-paper" /> : null;
          if (box.requestId === null || box.boxNumber === null) {
            // The legend says how many are open; announcing each empty square adds nothing.
            return <li key={`open-${index}`} className={look} aria-hidden="true" />;
          }
          const name = `${boxLabel(batchId, box.boxNumber)}, ${STATE_LABEL[box.state]}`;

          return (
            <li key={box.requestId}>
              <Tooltip>
                <TooltipTrigger
                  render={<Link href={`/admin/requests/${box.requestId}`} aria-label={name} className={cn(look, "outline-none focus-visible:ring-2 focus-visible:ring-wi-black/40 focus-visible:ring-offset-2")} />}
                >
                  {mark}
                </TooltipTrigger>
                <TooltipContent>{name}</TooltipContent>
              </Tooltip>
            </li>
          );
        })}
      </ul>
      <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-2 p-0">
        {LEGEND_ORDER.filter((state) => (counts.get(state) ?? 0) > 0).map((state) => (
          <li key={state} className="flex items-center gap-1.5 text-xs text-wi-ink-500">
            <span aria-hidden className={cn("size-2.5 rounded-[3px]", STATE_LOOK[state], state === "holding" && "border")} />
            {STATE_LABEL[state]} <span className="tabular-nums">{counts.get(state)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
