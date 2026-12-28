"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { sendEarlyAccessStepAction, startEarlyAccessSendAction } from "@/app/actions/admin-early-access.action";
import { AdminConfirmDialog } from "@/components/admin/AdminConfirmDialog";
import { AdminStatsCard } from "@/components/admin/AdminStatsCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface AdminEarlyAccessSendProps {
  /** The saved version these numbers and this preview belong to; the server refuses any other. */
  version: string;
  /** People who will get it on this press. */
  remaining: number;
  /** People who already have it. */
  sent: number;
  /** Why it can't be sent yet, or null when it can. */
  blocker: string | null;
  /** The opening time when it is still ahead, such as "Friday 5 February 2027, 10:00 WIB". */
  opensLater: string | null;
}

const people = (count: number) => `${count} ${count === 1 ? "person" : "people"}`;

/** The one button that emails the waitlist: a typed count to confirm, then live progress until everyone has it. */
export function AdminEarlyAccessSend({ version, remaining, sent, blocker, opensLater }: AdminEarlyAccessSendProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [run, setRun] = useState<{ sent: number; total: number; isRunning: boolean; stopped: string | null } | null>(null);
  const isRunning = run?.isRunning === true;

  function open() {
    setTyped("");
    setError(null);
    setIsOpen(true);
  }

  /** Lines everyone up, then sends group by group. Closing the tab stops after the current group; pressing send again goes on. */
  async function send() {
    const total = remaining;
    setIsStarting(true);
    let done = 0;
    let stopped: string | null = null;
    try {
      const start = await startEarlyAccessSendAction(version, total);
      if (!start.ok) {
        setError(start.message);
        return;
      }
      setIsOpen(false);
      setRun({ sent: 0, total, isRunning: true, stopped: null });
      for (let left = total; left > 0 && stopped === null; ) {
        const step = await sendEarlyAccessStepAction(version);
        done += step.sent;
        left = step.remaining;
        stopped = step.stopped;
        setRun({ sent: done, total, isRunning: true, stopped: null });
      }
    } catch {
      stopped = "The connection dropped. Press send again: it goes on where it stopped and repeats nobody.";
    } finally {
      setIsStarting(false);
    }
    setIsOpen(false);
    setRun({ sent: done, total, isRunning: false, stopped });
    router.refresh();
  }

  return (
    <AdminStatsCard title="3. Send to the waitlist" note="Goes once to each person. If it stops halfway, press again and it carries on with the rest.">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={open} disabled={blocker !== null || remaining === 0 || isRunning}>
          {isRunning ? `Sending ${run.sent} of ${run.total}` : remaining === 0 ? "Send to the waitlist" : `Send to ${people(remaining)}`}
        </Button>
        {!isRunning && remaining === 0 && blocker === null && <p className="m-0 text-sm text-wi-ink-500">{sent > 0 ? "Everyone on the waitlist has it." : "Nobody to send to yet."}</p>}
      </div>
      {blocker !== null && <p className="m-0 text-sm text-wi-black">{blocker}</p>}
      {isRunning && <p role="status" className="m-0 text-sm text-wi-ink-500">Keep this page open until it&apos;s done.</p>}
      {run !== null && !run.isRunning && (
        <p role={run.stopped === null ? "status" : "alert"} className={run.stopped === null ? "m-0 text-sm font-medium text-wi-success" : "m-0 text-sm font-medium text-wi-error"}>
          Sent to {people(run.sent)}. {run.stopped}
        </p>
      )}
      <AdminConfirmDialog
        open={isOpen}
        onOpenChange={setIsOpen}
        title={`Email ${people(remaining)}?`}
        body={`This sends the early access email, with the shop password in it, to ${people(remaining)} on the waitlist. It can't be taken back.`}
        confirmLabel={`Send to ${people(remaining)}`}
        savingLabel="Starting"
        isSaving={isStarting}
        error={error}
        onConfirm={() => void send()}
        isConfirmDisabled={typed.trim() !== String(remaining)}
      >
        {opensLater !== null && (
          <p className="m-0 text-sm font-medium text-wi-black">The email says the shop opens {opensLater}, but Shopify&apos;s password works as soon as people have it. Set that password in Shopify only at the opening time, or send this then.</p>
        )}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="early-confirm-count">Type {remaining} to confirm</Label>
          <Input id="early-confirm-count" inputMode="numeric" autoComplete="off" value={typed} onChange={(event) => setTyped(event.target.value)} />
        </div>
      </AdminConfirmDialog>
    </AdminStatsCard>
  );
}
