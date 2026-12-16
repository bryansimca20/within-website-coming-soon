"use server";

import { revalidatePath } from "next/cache";

import type { BatchPhaseResult, BatchSettingsState, CreateBatchState } from "@/app/utils/admin-state";
import { db } from "@/db/client";
import { sampleBatchPhaseEnum, samplePaymentMethodEnum } from "@/db/schema";
import { requireAdmin } from "@/lib/admin-session";
import { SampleBatchService } from "@/services/sample-batch.service";

/** Creates the next numbered batch as coming soon. Only capacity is asked for. */
export async function createBatchAction(_previous: CreateBatchState, formData: FormData): Promise<CreateBatchState> {
  await requireAdmin();
  const capacity = Number(formData.get("capacity"));
  const result = await SampleBatchService.create(db, capacity, new Date());
  if (!result.ok) {
    return { error: result.message };
  }
  revalidatePath("/admin", "layout");

  return { createdLabel: result.batch.label };
}

/** Changes a batch's capacity. Lowering it below the claimed count is allowed; a closed batch is refused. */
export async function saveBatchCapacityAction(_previous: BatchSettingsState, formData: FormData): Promise<BatchSettingsState> {
  await requireAdmin();
  const batchId = String(formData.get("batchId") ?? "");
  const result = await SampleBatchService.setCapacity(db, batchId, Number(formData.get("capacity")));
  if (!result.ok) {
    return { error: result.message };
  }
  revalidatePath("/admin", "layout");
  revalidatePath("/");

  return { saved: true };
}

/** Changes how long a batch's new requests hold a box unpaid. Existing holds keep their expiry; a closed batch is refused. */
export async function saveBatchHoldAction(_previous: BatchSettingsState, formData: FormData): Promise<BatchSettingsState> {
  await requireAdmin();
  const batchId = String(formData.get("batchId") ?? "");
  const result = await SampleBatchService.setPaymentWindow(db, batchId, Number(formData.get("minutes")));
  if (!result.ok) {
    return { error: result.message };
  }
  revalidatePath("/admin", "layout");

  return { saved: true };
}

/** Changes what /sample shows for a batch, after the founder confirmed it. Opening is refused while another batch is open. */
export async function setBatchPhaseAction(batchId: string, phaseValue: string): Promise<BatchPhaseResult> {
  await requireAdmin();
  const phase = sampleBatchPhaseEnum.enumValues.find((value) => value === phaseValue);
  if (phase === undefined) {
    return { ok: false, message: "Unknown status." };
  }
  const result = await SampleBatchService.setPhase(db, batchId, phase);
  revalidatePath("/admin", "layout");
  revalidatePath("/");

  return result;
}

/** Sets how a batch's new requests pay, after the founder confirmed it. Refused while it holds unpaid requests. */
export async function setBatchPaymentMethodAction(batchId: string, methodValue: string): Promise<BatchPhaseResult> {
  await requireAdmin();
  const method = samplePaymentMethodEnum.enumValues.find((value) => value === methodValue);
  if (method === undefined) {
    return { ok: false, message: "Unknown payment method." };
  }
  const result = await SampleBatchService.setPaymentMethod(db, batchId, method, new Date());
  revalidatePath("/admin", "layout");

  return result;
}

/** Removes a batch with no requests, after the founder confirmed it. */
export async function removeBatchAction(batchId: string): Promise<BatchPhaseResult> {
  await requireAdmin();
  const result = await SampleBatchService.remove(db, batchId);
  revalidatePath("/admin", "layout");
  revalidatePath("/");

  return result;
}
