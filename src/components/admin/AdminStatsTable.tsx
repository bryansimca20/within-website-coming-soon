import type { IBatchRow, IFunnel } from "@/app/utils/sample-stats";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { formatAverage, percentOf } from "./utils/stats-format";

/** The numbers one table line shows: a batch, or every batch together. */
interface IStatsTableLine {
  label: string;
  isOpen: boolean;
  boxes: number;
  funnel: IFunnel;
  paidWithinHour: number;
  averageStars: number | null;
}

interface AdminStatsTableProps {
  rows: IBatchRow[];
  /** Every batch together; people in two batches count once. */
  total: Omit<IStatsTableLine, "label" | "isOpen">;
}

const HEADINGS = ["Batch", "Boxes", "People", "Paid", "Paid in 1 hour", "Did not pay", "Delivered", "Checked in", "Stars"];
const NUMBER = "text-right tabular-nums";

function Line({ line, isTotal }: { line: IStatsTableLine; isTotal: boolean }) {
  const { funnel } = line;
  const cell = isTotal ? `${NUMBER} font-medium text-wi-black` : `${NUMBER} text-wi-ink-700`;

  return (
    <TableRow>
      <TableCell className="font-medium text-wi-black">
        <span className="flex items-center gap-2">
          {line.label}
          {line.isOpen && <span className="rounded-full bg-wi-black px-2 py-0.5 text-[11px] font-medium text-wi-paper">Open</span>}
        </span>
      </TableCell>
      <TableCell className={cell}>{line.boxes}</TableCell>
      <TableCell className={cell}>{funnel.people}</TableCell>
      <TableCell className={cell}>{funnel.paid}</TableCell>
      <TableCell className={cell}>{funnel.paid === 0 ? "Not yet" : percentOf(line.paidWithinHour, funnel.paid)}</TableCell>
      <TableCell className={cell}>{funnel.didNotPay}</TableCell>
      <TableCell className={cell}>{funnel.delivered}</TableCell>
      <TableCell className={cell}>
        {funnel.delivered === 0 ? "Not yet" : <>{funnel.checkedIn}<span className="ml-2 font-normal text-wi-ink-500">{percentOf(funnel.checkedIn, funnel.delivered)}</span></>}
      </TableCell>
      <TableCell className={cell}>{formatAverage(line.averageStars)}</TableCell>
    </TableRow>
  );
}

/** Every batch side by side, newest first, then the total. Rates use each line's own base. */
export function AdminStatsTable({ rows, total }: AdminStatsTableProps) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {HEADINGS.map((heading, index) => <TableHead key={heading} className={index === 0 ? "text-wi-ink-500" : `${NUMBER} text-wi-ink-500`}>{heading}</TableHead>)}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <Line key={row.batch.id} isTotal={false} line={{ label: row.batch.label, isOpen: row.batch.phase === "open", boxes: row.batch.capacity, funnel: row.funnel, paidWithinHour: row.paidWithinHour, averageStars: row.averageStars }} />
        ))}
        <Line isTotal line={{ label: "All batches", isOpen: false, ...total }} />
      </TableBody>
    </Table>
  );
}
