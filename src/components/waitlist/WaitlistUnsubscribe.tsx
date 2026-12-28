"use client";

import { useFormStatus } from "react-dom";

import { unsubscribeAction } from "@/app/actions/unsubscribe.action";

import { UNSUBSCRIBE_COPY } from "./utils/unsubscribe-copy";

interface WaitlistUnsubscribeProps {
  token: string;
  isDone: boolean;
  /** The link came from a test email. */
  isTest: boolean;
}

function UnsubscribeButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="flex h-14 w-full cursor-pointer items-center justify-center bg-brand-ink px-5 text-base font-semibold text-brand-mist transition-transform duration-150 ease-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink active:scale-[0.97] disabled:cursor-default"
    >
      {pending ? UNSUBSCRIBE_COPY.ask.saving : UNSUBSCRIBE_COPY.ask.button}
    </button>
  );
}

/** Leaving the waitlist: one button, then a plain goodbye. */
export function WaitlistUnsubscribe({ token, isDone, isTest }: WaitlistUnsubscribeProps) {
  const copy = isDone ? UNSUBSCRIBE_COPY.done : UNSUBSCRIBE_COPY.ask;

  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-col gap-3" role={isDone ? "status" : undefined}>
        <h1 className="m-0 text-[32px] leading-9 font-normal tracking-[-0.02em] text-balance desk:text-[44px] desk:leading-[48px]">{copy.headline}</h1>
        <p className="m-0 text-[17px] leading-[26px] text-pretty">{copy.body}</p>
        {isTest && <p className="m-0 text-[13px] leading-[18px] text-brand-muted">{UNSUBSCRIBE_COPY.test}</p>}
      </div>
      {!isDone && (
        <form action={unsubscribeAction}>
          <input type="hidden" name="token" value={token} />
          <UnsubscribeButton />
        </form>
      )}
    </div>
  );
}
