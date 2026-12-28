"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { saveEarlyAccessAction } from "@/app/actions/admin-early-access.action";
import { AdminStatsCard } from "@/components/admin/AdminStatsCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface AdminEarlyAccessDetailsProps {
  shopUrl: string;
  shopPassword: string;
  includeSamplers: boolean;
  /** The early access date in words, or null while none is set. Shown only: it's changed on the Waitlist page. */
  opens: string | null;
}

/** What the email says about getting in: shop address, password and opening date, plus whether samplers get it too. */
export function AdminEarlyAccessDetails({ opens, ...saved }: AdminEarlyAccessDetailsProps) {
  // Held here, not in the form, so a refused save keeps what was typed.
  const [values, setValues] = useState(saved);
  const [state, action, isPending] = useActionState(saveEarlyAccessAction, null);
  const isChanged = Object.entries(saved).some(([key, value]) => values[key as keyof typeof saved] !== value);

  return (
    <AdminStatsCard title="1. Details" note="What the email tells people. Changing any of the first three means testing again.">
      <form action={action} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="early-shop-url">Shop address</Label>
          <Input id="early-shop-url" name="shopUrl" value={values.shopUrl} onChange={(event) => setValues({ ...values, shopUrl: event.target.value })} autoComplete="off" spellCheck={false} required />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="early-shop-password">Shop password</Label>
            <Input id="early-shop-password" name="shopPassword" value={values.shopPassword} onChange={(event) => setValues({ ...values, shopPassword: event.target.value })} aria-describedby="early-shop-password-help" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={100} />
            <p id="early-shop-password-help" className="m-0 text-xs leading-[18px] text-wi-ink-500">The same one as in Shopify, under Online Store, Preferences.</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <p className="m-0 text-sm leading-none font-medium">Opens at</p>
            <p className="m-0 flex min-h-9 items-center text-sm text-wi-black">{opens ?? "No date yet"}</p>
            <p className="m-0 text-xs leading-[18px] text-wi-ink-500">The moment the waitlist closes. <Link href="/admin/waitlist" className="text-wi-black underline underline-offset-2">{opens === null ? "Set it" : "Change it"} on the Waitlist page</Link>.</p>
          </div>
        </div>
        <Label htmlFor="early-samplers" className="items-start leading-5 font-normal text-wi-ink-700">
          <input id="early-samplers" name="includeSamplers" type="checkbox" checked={values.includeSamplers} onChange={(event) => setValues({ ...values, includeSamplers: event.target.checked })} className="mt-0.5 size-4 shrink-0 accent-wi-black" />
          Also send to people who only requested a sample
        </Label>
        <div className="flex items-center gap-3">
          <Button type="submit" size="sm" disabled={isPending || !isChanged}>{isPending ? "Saving" : "Save"}</Button>
          {state !== null && "error" in state && <p role="alert" className="m-0 text-xs text-wi-error">{state.error}</p>}
          {state !== null && "saved" in state && !isChanged && <p role="status" className="m-0 text-xs font-medium text-wi-success">Saved.</p>}
        </div>
      </form>
    </AdminStatsCard>
  );
}
