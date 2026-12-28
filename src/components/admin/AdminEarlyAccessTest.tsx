"use client";

import { useActionState } from "react";

import { sendEarlyAccessTestAction } from "@/app/actions/admin-early-access.action";
import { AdminStatsCard } from "@/components/admin/AdminStatsCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface AdminEarlyAccessTestProps {
  /** "Tested on 27 Oct, 10:00 at you@email.com", or null while this version is untested. */
  lastTest: string | null;
}

/** Sends the saved email to one typed address, and says whether this version has been tested. */
export function AdminEarlyAccessTest({ lastTest }: AdminEarlyAccessTestProps) {
  const [state, action, isPending] = useActionState(sendEarlyAccessTestAction, null);

  return (
    <AdminStatsCard title="2. Test" note="Sends the saved version to one address, greeting a made-up Alya. Nobody on the waitlist gets it.">
      <form action={action} className="flex flex-col gap-1.5">
        <Label htmlFor="early-test-email">Send a test to</Label>
        <div className="flex flex-wrap items-center gap-2">
          <Input id="early-test-email" name="email" type="email" placeholder="you@email.com" autoComplete="email" required className="min-w-0 flex-1" />
          <Button type="submit" size="sm" variant="secondary" disabled={isPending}>{isPending ? "Sending" : "Send test"}</Button>
        </div>
      </form>
      {state !== null && "error" in state && <p role="alert" className="m-0 text-xs text-wi-error">{state.error}</p>}
      {state !== null && "sentTo" in state && <p role="status" className="m-0 text-xs font-medium text-wi-success">Sent to {state.sentTo}.</p>}
      <p className="m-0 text-xs text-wi-ink-500">{lastTest ?? "This version hasn't been tested yet."}</p>
    </AdminStatsCard>
  );
}
