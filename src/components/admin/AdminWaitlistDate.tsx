"use client";

import { type FormEvent, type ReactNode, useId, useState, useTransition } from "react";

import { removeEarlyAccessOpeningAction, removeWaitlistClosingAction, setEarlyAccessOpeningAction, setWaitlistClosingAction } from "@/app/actions/admin-waitlist.action";
import type { WaitlistDateResult } from "@/app/utils/admin-state";
import { formatClosingLong, parseJakartaInputValue } from "@/app/utils/waitlist-window";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { AdminConfirmDialog } from "./AdminConfirmDialog";

/** Which of the two dates a card changes. */
type WaitlistDateKind = "closing" | "opening";

/** The confirmation popup's words. */
interface IConfirmCopy {
  title: string;
  body: string;
  confirm: string;
}

/** One date's words and actions. `hasPassed` is whether the stored date is behind us. */
interface IWaitlistDateSetup {
  title: string;
  help: string;
  set: (value: string) => Promise<WaitlistDateResult>;
  remove: () => Promise<WaitlistDateResult>;
  removeLabel: (hasPassed: boolean) => string;
  confirmSet: (label: string, hasPassed: boolean) => IConfirmCopy;
  confirmRemove: (hasPassed: boolean) => IConfirmCopy;
}

const SETUP: Record<WaitlistDateKind, IWaitlistDateSetup> = {
  closing: {
    title: "Waitlist closes",
    help: "The homepage counts down to this date. You can still move it.",
    set: setWaitlistClosingAction,
    remove: removeWaitlistClosingAction,
    removeLabel: (hasPassed) => (hasPassed ? "Open again" : "Remove date"),
    confirmSet: (label, hasPassed) => ({
      title: hasPassed ? "Open the waitlist again until this date?" : "Close the waitlist at this time?",
      body: `Nobody can join after ${label}. The homepage counts down to it from now.`,
      confirm: hasPassed ? "Open until this date" : "Set date",
    }),
    confirmRemove: (hasPassed) =>
      hasPassed
        ? { title: "Open the waitlist again?", body: "People can join again. The homepage goes back to its usual look, with no countdown and no early access.", confirm: "Open the waitlist" }
        : { title: "Remove the date?", body: "The waitlist stays open until you set a new date. The homepage goes back to its usual look, with no countdown and no early access.", confirm: "Remove date" },
  },
  opening: {
    title: "Early access opens",
    help: "The homepage names this date as soon as you set it. It doesn't unlock the shop or send the email.",
    set: setEarlyAccessOpeningAction,
    remove: removeEarlyAccessOpeningAction,
    removeLabel: () => "Remove date",
    confirmSet: (label) => ({ title: "Open early access at this time?", body: `The homepage tells visitors that early access opens on ${label}.`, confirm: "Set date" }),
    confirmRemove: () => ({ title: "Remove the date?", body: "The homepage stops naming a date for early access.", confirm: "Remove date" }),
  },
};

interface AdminWaitlistDateProps {
  kind: WaitlistDateKind;
  /** The stored date as a `datetime-local` value in Jakarta time; null while none is set. */
  value: string | null;
  hasPassed: boolean;
  /** Where things stand, under the title. */
  children: ReactNode;
}

/** What the popup is asking about: saving the typed date, or removing the stored one. */
type PendingChange = { kind: "set"; value: string; label: string } | { kind: "remove" };

/** One of the waitlist's dates. Setting or removing it opens a popup; nothing changes until it is confirmed. */
export function AdminWaitlistDate({ kind, value, hasPassed, children }: AdminWaitlistDateProps) {
  const id = useId();
  const [pending, setPending] = useState<PendingChange | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startTransition] = useTransition();
  const setup = SETUP[kind];
  const copy = pending === null ? null : pending.kind === "set" ? setup.confirmSet(pending.label, hasPassed) : setup.confirmRemove(hasPassed);

  function ask(change: PendingChange) {
    setFieldError(null);
    setError(null);
    setPending(change);
    setIsOpen(true);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typed = String(new FormData(event.currentTarget).get("date") ?? "");
    const date = parseJakartaInputValue(typed);
    if (date === null || date.getTime() <= Date.now()) {
      setFieldError(date === null ? "Pick a date and a time." : "Pick a date and time that hasn't passed.");
      return;
    }
    ask({ kind: "set", value: typed, label: formatClosingLong(date) });
  }

  function confirm() {
    if (pending === null) return;
    startTransition(async () => {
      const result = pending.kind === "set" ? await setup.set(pending.value) : await setup.remove();
      if (result.ok) {
        setIsOpen(false);
      } else {
        setError(result.message);
      }
    });
  }

  return (
    <section aria-labelledby={`${id}-title`} className="flex max-w-2xl flex-col gap-5 rounded-[var(--wi-radius-card)] bg-wi-paper p-6 shadow-[var(--wi-shadow-card)]">
      <div className="flex flex-col gap-1.5">
        <h2 id={`${id}-title`} className="m-0 text-h3 font-medium tracking-[-0.02em] text-wi-black">{setup.title}</h2>
        {children}
      </div>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-date`}>Date and time, Jakarta time (WIB)</Label>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            key={value}
            id={`${id}-date`}
            name="date"
            type="datetime-local"
            defaultValue={value ?? ""}
            onChange={() => setFieldError(null)}
            aria-invalid={fieldError !== null}
            aria-describedby={fieldError === null ? `${id}-help` : `${id}-error ${id}-help`}
            className="w-60 tabular-nums"
          />
          <Button type="submit" size="sm">{value === null ? "Set date" : "Change date"}</Button>
          {value !== null && <Button type="button" size="sm" variant="ghost" onClick={() => ask({ kind: "remove" })}>{setup.removeLabel(hasPassed)}</Button>}
        </div>
        {fieldError !== null && <p id={`${id}-error`} role="alert" className="m-0 text-xs text-wi-error">{fieldError}</p>}
        <p id={`${id}-help`} className="m-0 text-xs leading-relaxed text-wi-ink-500">{setup.help}</p>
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
