"use client";

import { useActionState } from "react";

import { saveBatchCapacityAction, saveBatchHoldAction } from "@/app/actions/admin-batch.action";
import { AdminBatchPaymentMethod } from "@/components/admin/AdminBatchPaymentMethod";
import { AdminBatchStatusControl } from "@/components/admin/AdminBatchStatusControl";
import { AdminRemoveBatchButton } from "@/components/admin/AdminRemoveBatchButton";
import { PAYMENT_METHOD_LABEL } from "@/components/admin/utils/admin-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SampleBatchPhase, SamplePaymentMethod } from "@/db/schema";

interface AdminBatchSettingsProps {
  id: string;
  label: string;
  capacity: number;
  phase: SampleBatchPhase;
  /** How new requests pay; switched through a confirmation popup, shown as text once closed. */
  paymentMethod: SamplePaymentMethod;
  /** Every request ever made, expired included. Zero lets the batch be removed. */
  requests: number;
  /** How long a new request holds a box unpaid, in minutes; locked once closed. */
  paymentWindowMinutes: number;
}

/** A batch's header controls: status and payment method (each through a confirmation popup), capacity and hold (locked once closed), and remove while it is empty. */
export function AdminBatchSettings({ id, label, capacity, phase, paymentMethod, requests, paymentWindowMinutes }: AdminBatchSettingsProps) {
  const [state, action, isPending] = useActionState(saveBatchCapacityAction, null);
  const [holdState, holdAction, isHoldPending] = useActionState(saveBatchHoldAction, null);
  const isClosed = phase === "closed";

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-wi-ink-500">
        <AdminBatchStatusControl key={phase} batchId={id} label={label} capacity={capacity} phase={phase} />
        {isClosed ? (
          <span>Capacity <span className="text-wi-black tabular-nums">{capacity}</span></span>
        ) : (
          <form action={action} className="flex items-center gap-2">
            <input type="hidden" name="batchId" value={id} />
            <label htmlFor={`capacity-${id}`}>Capacity</label>
            <Input key={capacity} id={`capacity-${id}`} name="capacity" type="number" min={1} max={10000} defaultValue={capacity} className="h-8 w-20 bg-wi-paper tabular-nums" />
            <Button type="submit" size="sm" variant="secondary" disabled={isPending} aria-label="Save capacity">{isPending ? "Saving" : "Save"}</Button>
            {state !== null && "error" in state && <p role="alert" className="m-0 text-xs text-wi-error">{state.error}</p>}
            {state !== null && "saved" in state && <p role="status" className="m-0 text-xs font-medium text-wi-success">Saved.</p>}
          </form>
        )}
        {isClosed ? (
          <span>Hold <span className="text-wi-black tabular-nums">{paymentWindowMinutes}</span> minutes</span>
        ) : (
          <form action={holdAction} className="flex items-center gap-2">
            <input type="hidden" name="batchId" value={id} />
            <label htmlFor={`hold-${id}`}>Hold</label>
            <Input key={paymentWindowMinutes} id={`hold-${id}`} name="minutes" type="number" min={15} max={1440} step={1} defaultValue={paymentWindowMinutes} aria-describedby={`hold-help-${id}`} className="h-8 w-20 bg-wi-paper tabular-nums" />
            <span>minutes</span>
            <Button type="submit" size="sm" variant="secondary" disabled={isHoldPending} aria-label="Save hold">{isHoldPending ? "Saving" : "Save"}</Button>
            {holdState !== null && "error" in holdState && <p role="alert" className="m-0 text-xs text-wi-error">{holdState.error}</p>}
            {holdState !== null && "saved" in holdState && <p role="status" className="m-0 text-xs font-medium text-wi-success">Saved.</p>}
          </form>
        )}
        {isClosed ? (
          <span>Payment <span className="text-wi-black">{PAYMENT_METHOD_LABEL[paymentMethod]}</span></span>
        ) : (
          <AdminBatchPaymentMethod key={paymentMethod} batchId={id} label={label} method={paymentMethod} />
        )}
        {requests === 0 && phase !== "open" && <AdminRemoveBatchButton batchId={id} label={label} />}
      </div>
      {!isClosed && <p id={`hold-help-${id}`} className="m-0 text-xs text-wi-ink-500">Hold is how long a box waits for payment. It changes new requests only. 15 to 1440 minutes.</p>}
    </>
  );
}
