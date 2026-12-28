"use client";

import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { type FormEvent, type JSX, useCallback, useEffect, useState, useTransition } from "react";

import { ATTRIBUTION_FIELDS, type IAttribution, mergeAttribution, readAttributionFromSearch } from "@/app/utils/attribution";
import { checkSampleEmailAction } from "@/app/actions/check-sample-email.action";
import { requestSampleAction } from "@/app/actions/request-sample.action";
import { HONEYPOT_TIMESTAMP_FIELD, HONEYPOT_TRAP_FIELD } from "@/app/utils/honeypot";
import {
  type ISampleRequestInput,
  SAMPLE_STEP_FIELDS,
  type SampleStep,
  validateSampleStep,
} from "@/app/utils/sample-request-input";
import type { IWaitlistWindow } from "@/app/utils/waitlist-window";
import { GENERIC_ERROR_MESSAGE, SampleEmailCheck, SampleRequestOutcome } from "@/app/utils/sample-state";
import type { ISampleBatchShown } from "@/services/sample-request.service";

import { SampleContactLine } from "./SampleContactLine";
import { SampleIntro } from "./SampleIntro";
import { SampleNotice } from "./SampleNotice";
import { SampleStepContact } from "./SampleStepContact";
import { SampleStepIndicator } from "./SampleStepIndicator";
import { SampleStepSessions } from "./SampleStepSessions";
import { SampleStepShipping } from "./SampleStepShipping";
import { SampleStepTraining } from "./SampleStepTraining";
import { SampleStepWithin } from "./SampleStepWithin";
import { SampleSubmitButton } from "./SampleSubmitButton";
import { readStoredAttribution, storeAttribution } from "./utils/attribution-storage";
import { SampleEvent, trackSampleEvent } from "./utils/sample-analytics";
import { formatPayButton, SAMPLE_COPY } from "./utils/sample-copy";
import { clearSampleDraft, readSampleDraft, storeSampleDraft } from "./utils/sample-draft-storage";
import type { ISampleStepProps, SampleFieldErrors } from "./utils/sample-form-types";
import { openSnap } from "./utils/snap";
import { SAMPLE_ALERT_FADE, SAMPLE_STEP_SLIDE } from "./utils/sample-motion";
import { useSampleStepHistory } from "./utils/use-sample-step-history";

type Ending = { kind: "full" } | { kind: "already"; email: string } | null;

const ATTRIBUTION_KEYS = Object.keys(ATTRIBUTION_FIELDS) as Array<keyof IAttribution>;
const STEPS: SampleStep[] = [1, 2, 3, 4, 5];
const STEP_SCREENS: Record<SampleStep, (props: ISampleStepProps) => JSX.Element> = {
  1: SampleStepContact,
  2: SampleStepTraining,
  3: SampleStepSessions,
  4: SampleStepWithin,
  5: SampleStepShipping,
};

/** The URL's attribution, with an earlier visit's filling the gaps. Read fresh, so the URL always wins. */
function currentAttribution(): IAttribution {
  return mergeAttribution(readAttributionFromSearch(window.location.search), readStoredAttribution());
}

/** The intro, then five short steps. Holds every value, validates each step before moving on, then pays. */
interface SampleRequestFormProps {
  /** The open batch this request joins. */
  batch: ISampleBatchShown;
  waitlistWindow: IWaitlistWindow;
}

export function SampleRequestForm({ batch, waitlistWindow }: SampleRequestFormProps) {
  const router = useRouter();
  const { screen, direction, goForward, goBack, returnTo } = useSampleStepHistory();
  // Restored from this tab after a reload. Safe to read on the first render: the intro (screen 0) shows no values.
  const [values, setValues] = useState<ISampleRequestInput>(readSampleDraft);
  const [errors, setErrors] = useState<SampleFieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [ending, setEnding] = useState<Ending>(null);
  const [isPending, startTransition] = useTransition();
  const [renderedAt] = useState(() => String(Date.now()));

  useEffect(() => {
    const attribution = currentAttribution();
    storeAttribution(attribution);
    trackSampleEvent(SampleEvent.Landed, { ref: attribution.ref ?? "", utm_source: attribution.utmSource ?? "" });
  }, []);

  const change = useCallback((patch: Partial<ISampleRequestInput>) => {
    setValues((previous) => storeSampleDraft({ ...previous, ...patch }));
    setServerError(null);
    setErrors((previous) => {
      const next = { ...previous };
      for (const key of Object.keys(patch) as Array<keyof ISampleRequestInput>) delete next[key];
      return next;
    });
  }, []);

  function validateStep(step: SampleStep): boolean {
    const stepErrors = validateSampleStep(step, values);
    setErrors(stepErrors);
    const firstField = SAMPLE_STEP_FIELDS[step].find((field) => stepErrors[field] !== undefined);
    if (firstField !== undefined) {
      document.getElementById(firstField)?.focus();
      document.getElementsByName(firstField)[0]?.scrollIntoView({ block: "center" });
      return false;
    }
    return true;
  }

  function submit(formData: FormData) {
    const attribution = currentAttribution();
    for (const key of ATTRIBUTION_KEYS) formData.set(key, attribution[key] ?? "");

    startTransition(async () => {
      try {
        const result = await requestSampleAction(formData);
        const isHeld = result.outcome === SampleRequestOutcome.Pay || result.outcome === SampleRequestOutcome.Transfer;
        if (isHeld) clearSampleDraft();
        if (isHeld) trackSampleEvent(SampleEvent.SubmitSucceeded, { ref: attribution.ref ?? "", courier: values.courierCompany });
        // A bank-transfer box is paid on the status page, which shows the account and the code.
        if (result.outcome === SampleRequestOutcome.Transfer) return router.push(result.statusUrl);
        if (result.outcome === SampleRequestOutcome.Pay) {
          trackSampleEvent(SampleEvent.PaymentOpened);
          // Xendit has no sheet: its hosted page takes over the tab and returns to the status page.
          if (result.snapToken === null) return window.location.assign(result.paymentUrl);
          if (!openSnap(result.snapToken, () => router.push(result.statusUrl))) router.push(result.statusUrl);
          return;
        }
        if (result.outcome === SampleRequestOutcome.Full) return setEnding({ kind: "full" });
        if (result.outcome === SampleRequestOutcome.AlreadyRequested) return setEnding({ kind: "already", email: result.email });
        trackSampleEvent(SampleEvent.SubmitFailed, { reason: result.field ?? "server" });
        if (result.field === null) return setServerError(result.message);
        setErrors({ [result.field]: result.message });
        const owner = STEPS.find((candidate) => SAMPLE_STEP_FIELDS[candidate].includes(result.field ?? "email"));
        if (owner !== undefined) returnTo(owner);
      } catch {
        setServerError(GENERIC_ERROR_MESSAGE);
        trackSampleEvent(SampleEvent.SubmitFailed, { reason: "server" });
      }
    });
  }

  /** Stops an email that already owns a box here, not at payment. Fails open: the claim refuses it anyway. */
  function continuePastContact() {
    startTransition(async () => {
      const check = await checkSampleEmailAction(values.email).catch(() => SampleEmailCheck.Ok);
      if (check === SampleEmailCheck.Full) return setEnding({ kind: "full" });
      if (check === SampleEmailCheck.Ok) {
        trackSampleEvent(SampleEvent.StepCompleted, { step: "1" });
        return goForward(2);
      }
      setErrors({ email: SAMPLE_COPY.delivery.emailTaken });
      document.getElementById("email")?.focus();
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (screen === 0 || !validateStep(screen)) return;
    if (screen === 1) return continuePastContact();
    trackSampleEvent(SampleEvent.StepCompleted, { step: String(screen) });
    if (screen < 5) return goForward((screen + 1) as SampleStep);
    const formData = new FormData(event.currentTarget);
    for (const [key, value] of Object.entries(values)) formData.set(key, value);
    submit(formData);
  }

  if (ending !== null) {
    return ending.kind === "full" ? <SampleNotice kind="full" batch={batch} waitlistWindow={waitlistWindow} /> : <SampleNotice kind="already" email={ending.email} />;
  }

  if (screen === 0) {
    return (
      <SampleIntro
        batch={batch}
        onContinue={() => {
          trackSampleEvent(SampleEvent.IntroContinued);
          goForward(1);
        }}
      />
    );
  }

  const fee = Number(values.shippingFee);
  const isLast = screen === 5;
  const StepScreen = STEP_SCREENS[screen];
  const buttonLabel = screen === 1 && isPending ? SAMPLE_COPY.checking : !isLast ? SAMPLE_COPY.continue : isPending ? SAMPLE_COPY.opening : fee > 0 ? formatPayButton(fee) : SAMPLE_COPY.payShipping;

  return (
    <form onSubmit={handleSubmit} noValidate className="mx-auto flex w-full max-w-[560px] flex-col gap-8">
      <SampleStepIndicator step={screen} labels={SAMPLE_COPY.steps} counter={SAMPLE_COPY.stepCounter} onBack={goBack} />
      <AnimatePresence mode="popLayout" initial={false} custom={direction}>
        <motion.div key={screen} custom={direction} variants={SAMPLE_STEP_SLIDE} initial="enter" animate="center" exit="exit" className={SAMPLE_ALERT_FADE}>
          <StepScreen values={values} errors={errors} onChange={change} phoneHint={batch.paymentMethod === "bank_transfer" ? SAMPLE_COPY.delivery.whatsappHintBankTransfer : undefined} />
        </motion.div>
      </AnimatePresence>

      <div aria-hidden className="absolute top-0 -left-[9999px] size-0 overflow-hidden">
        <input name={HONEYPOT_TRAP_FIELD} type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>
      <input name={HONEYPOT_TIMESTAMP_FIELD} type="hidden" value={renderedAt} readOnly />

      {serverError !== null && <div className="flex flex-col gap-1"><p role="alert" className="m-0 text-[13px] leading-[18px] font-semibold text-brand-error">{serverError}</p><SampleContactLine /></div>}

      <SampleSubmitButton label={buttonLabel} disabled={isPending || (isLast && !(fee > 0))} isLast={isLast} />
      {isLast && batch.paymentMethod === "xendit" && <p className="-mt-5 mb-0 text-[13px] leading-[18px] text-brand-muted">{SAMPLE_COPY.xenditNote}</p>}
    </form>
  );
}
