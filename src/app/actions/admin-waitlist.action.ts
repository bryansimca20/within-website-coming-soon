"use server";

import { revalidatePath } from "next/cache";

import type { WaitlistDateResult } from "@/app/utils/admin-state";
import { parseJakartaInputValue } from "@/app/utils/waitlist-window";
import { db } from "@/db/client";
import { requireAdmin } from "@/lib/admin-session";
import { WaitlistSettingsService } from "@/services/waitlist-settings.service";

const UNREADABLE: WaitlistDateResult = { ok: false, message: "Pick a date and a time." };

/** Shows a changed date at once, in admin and on the homepage. */
function refresh(): void {
  revalidatePath("/admin", "layout");
  revalidatePath("/");
}

/** Sets when the waitlist closes, after the founder confirmed it. The value is a `datetime-local` string read as Jakarta time. */
export async function setWaitlistClosingAction(value: string): Promise<WaitlistDateResult> {
  await requireAdmin();
  const closesAt = parseJakartaInputValue(String(value));
  if (closesAt === null) return UNREADABLE;
  const result = await WaitlistSettingsService.setClosesAt(db, closesAt, new Date());
  refresh();

  return result;
}

/** Removes the closing date, after the founder confirmed it. A closed waitlist opens again. */
export async function removeWaitlistClosingAction(): Promise<WaitlistDateResult> {
  await requireAdmin();
  const result = await WaitlistSettingsService.setClosesAt(db, null, new Date());
  refresh();

  return result;
}

/** Sets when early access opens, after the founder confirmed it. The value is a `datetime-local` string read as Jakarta time. */
export async function setEarlyAccessOpeningAction(value: string): Promise<WaitlistDateResult> {
  await requireAdmin();
  const opensAt = parseJakartaInputValue(String(value));
  if (opensAt === null) return UNREADABLE;
  const result = await WaitlistSettingsService.setOpensAt(db, opensAt, new Date());
  refresh();

  return result;
}

/** Removes the early access date, after the founder confirmed it. */
export async function removeEarlyAccessOpeningAction(): Promise<WaitlistDateResult> {
  await requireAdmin();
  const result = await WaitlistSettingsService.setOpensAt(db, null, new Date());
  refresh();

  return result;
}
