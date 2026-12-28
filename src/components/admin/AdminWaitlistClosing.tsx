"use client";

import { type FormEvent, useState, useTransition } from "react";

import { removeWaitlistClosingAction, setWaitlistClosingAction } from "@/app/actions/admin-waitlist.action";
import { formatClosingLong, parseJakartaInputValue } from "@/app/utils/waitlist-window";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { AdminConfirmDialog } from "./AdminConfirmDialog";
import { AdminStatusPill } from "./AdminStatusPill";

interface AdminWaitlistClosingProps {
  /** The stored date as a `datetime-local` value in Jakarta time; null while none is set. */
  closingValue: string | null;
  /** The same date in words, such as "Friday 15 January 2027, 23:59 WIB". */
  closingLabel: string | null;
  isClosed: boolean;
}

/** What the popup is asking about: saving the typed date, or removing the stored one. */
type PendingChange = { kind: "set"; value: string; label: string } | { kind: "remove" };

/** What the confirmation popup says, in the founder's terms: what visitors will see. */
function confirmCopy(change: PendingChange, isClosed: boolean) {
  if (change.kind === "remove") {
    return {
      title: isClosed ? "Open the waitlist again?" : "Remove the date?",
      body: isClosed ? "People can join again, and the homepage shows no countdown." : "The waitlist stays open until you set a new date. The homepage stops counting down.",
      confirm: isClosed ? "Open the waitlist" : "Remove date",
    };
  }
  return {
    title: isClosed ? "Open the waitlist again until this date?" : "Open early access at this time?",
    body: `Early access opens on ${change.label}, and the waitlist closes at that moment. The homepage starts counting down to it now.`,
    confirm: isClosed ? "Open until this date" : "Set date",
  };
}

/** The moment early access opens and the waitlist closes. Setting or removing it opens a popup; nothing changes until it is confirmed. */
export function AdminWaitlistClosing({ closingValue, closingLabel, isClosed }: AdminWaitlistClosingProps) {
  const [pending, setPending] = useState<PendingChange | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startTransition] = useTransition();
  const copy = pending === null ? null : confirmCopy(pending, isClosed);

  function ask(change: PendingChange) {
    setFieldError(null);
    setError(null);
    setPending(change);
    setIsOpen(true);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("closesAt") ?? "");
    const closesAt = parseJakartaInputValue(value);
    if (closesAt === null || closesAt.getTime() <= Date.now()) {
      setFieldError(closesAt === null ? "Pick a date and a time." : "Pick a date and time that hasn't passed.");
      return;
    }
    ask({ kind: "set", value, label: formatClosingLong(closesAt) });
  }

  function confirm() {
    if (pending === null) return;
    startTransition(async () => {
      const result = pending.kind === "set" ? await setWaitlistClosingAction(pending.value) : await removeWaitlistClosingAction();
      if (result.ok) {
        setIsOpen(false);
      } else {
        setError(result.message);
      }
    });
  }

  return (
    <section aria-labelledby="waitlist-closing" className="flex max-w-2xl flex-col gap-5 rounded-[var(--wi-radius-card)] bg-wi-paper p-6 shadow-[var(--wi-shadow-card)]">
      <div className="flex flex-col gap-1.5">
        <h2 id="waitlist-closing" className="m-0 flex items-center gap-2.5 text-h3 font-medium tracking-[-0.02em] text-wi-black">
          Early access opens <AdminStatusPill status={isClosed ? "closed" : "open"} />
        </h2>
        <p className="m-0 text-sm text-wi-ink-500">
          {closingLabel === null ? "No date yet. The waitlist stays open, and the homepage shows no countdown." : <><span className="font-medium text-wi-black">{closingLabel}</span>. {isClosed ? "The waitlist closed at that moment." : "The waitlist closes at that moment."}</>}
        </p>
      </div>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-1.5">
        <Label htmlFor="waitlist-closes-at">Date and time, Jakarta time (WIB)</Label>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            key={closingValue}
            id="waitlist-closes-at"
            name="closesAt"
            type="datetime-local"
            defaultValue={closingValue ?? ""}
            onChange={() => setFieldError(null)}
            aria-invalid={fieldError !== null}
            aria-describedby={fieldError === null ? "waitlist-closing-help" : "waitlist-closing-error waitlist-closing-help"}
            className="w-60 tabular-nums"
          />
          <Button type="submit" size="sm">{closingValue === null ? "Set date" : "Change date"}</Button>
          {closingValue !== null && <Button type="button" size="sm" variant="ghost" onClick={() => ask({ kind: "remove" })}>{isClosed ? "Open again" : "Remove date"}</Button>}
        </div>
        {fieldError !== null && <p id="waitlist-closing-error" role="alert" className="m-0 text-xs text-wi-error">{fieldError}</p>}
        <p id="waitlist-closing-help" className="m-0 text-xs leading-relaxed text-wi-ink-500">Visitors see this date and a countdown right away, so set it once the finish date from production is firm. You can still move it.</p>
      </form>
      <AdminConfirmDialog
        open={isOpen}
        onOpenChange={setIsOpen}
        title={copy?.title ?? ""}
        body={copy?.body ?? ""}
        confirmLabel={copy?.confirm ?? ""}
        savingLabel="Saving"
        isSaving={isSaving}
        error={error}
        onConfirm={confirm}
      />
    </section>
  );
}
