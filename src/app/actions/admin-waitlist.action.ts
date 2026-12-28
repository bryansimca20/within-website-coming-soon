"use server";

import { revalidatePath } from "next/cache";

import type { WaitlistClosingResult } from "@/app/utils/admin-state";
import { parseJakartaInputValue } from "@/app/utils/waitlist-window";
import { db } from "@/db/client";
import { requireAdmin } from "@/lib/admin-session";
import { WaitlistSettingsService } from "@/services/waitlist-settings.service";

/** Sets when the waitlist closes, after the founder confirmed it. The value is a `datetime-local` string read as Jakarta time. */
export async function setWaitlistClosingAction(value: string): Promise<WaitlistClosingResult> {
  await requireAdmin();
  const closesAt = parseJakartaInputValue(String(value));
  if (closesAt === null) {
    return { ok: false, message: "Pick a date and a time." };
  }
  const result = await WaitlistSettingsService.setClosesAt(db, closesAt, new Date());
  revalidatePath("/admin", "layout");
  revalidatePath("/");

  return result;
}

/** Removes the closing date, after the founder confirmed it. A closed waitlist opens again. */
export async function removeWaitlistClosingAction(): Promise<WaitlistClosingResult> {
  await requireAdmin();
  const result = await WaitlistSettingsService.setClosesAt(db, null, new Date());
  revalidatePath("/admin", "layout");
  revalidatePath("/");

  return result;
}
