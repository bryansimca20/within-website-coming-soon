import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

interface AdminStatsCardProps {
  title: string;
  /** What the numbers count, so every share has a named base. */
  note?: string;
  className?: string;
  children: ReactNode;
}

/** One statistics card: a title, an optional base note, then its chart. */
export function AdminStatsCard({ title, note, className, children }: AdminStatsCardProps) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-4 rounded-[var(--wi-radius-card)] bg-wi-paper p-5 shadow-[var(--wi-shadow-card)]", className)}>
      <div className="flex flex-col gap-1">
        <h2 className="m-0 text-sm font-medium text-wi-black">{title}</h2>
        {note !== undefined && <p className="m-0 text-xs leading-[18px] text-wi-ink-500">{note}</p>}
      </div>
      {children}
    </section>
  );
}

/** The one line a card shows when it has nothing to count yet. */
export function AdminStatsEmpty({ children }: { children: ReactNode }) {
  return <p className="m-0 text-sm text-wi-ink-500">{children}</p>;
}
