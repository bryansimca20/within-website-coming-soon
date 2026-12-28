import type { IWaitlistWindow } from "@/app/utils/waitlist-window";
import type { SamplePageState } from "@/services/sample-request.service";

import { SampleComingSoon } from "./SampleComingSoon";
import { SampleNotice } from "./SampleNotice";
import { SampleRequestForm } from "./SampleRequestForm";
import { SampleShell } from "./SampleShell";
import { SampleSnapScript } from "./SampleSnapScript";

interface SamplePageProps {
  state: SamplePageState;
  /** Midtrans batches only. */
  snapScriptUrl: string | null;
  /** When the waitlist closes; its button becomes an Instagram link after that. */
  waitlistWindow: IWaitlistWindow;
}

/** `/sample`: the batch it serves, as coming soon, the intro and five-step request, or the claimed notice. */
export function SamplePage({ state, snapScriptUrl, waitlistWindow }: SamplePageProps) {
  return (
    <SampleShell isWide={state.kind === "upcoming" || state.kind === "open"}>
      {state.kind === "upcoming" && <SampleComingSoon batch={state.batch} waitlistWindow={waitlistWindow} />}
      {state.kind === "open" && (
        <>
          {snapScriptUrl !== null && <SampleSnapScript src={snapScriptUrl} />}
          <SampleRequestForm batch={state.batch} waitlistWindow={waitlistWindow} />
        </>
      )}
      {state.kind === "closed" && <SampleNotice kind="full" batch={state.batch} waitlistWindow={waitlistWindow} />}
      {state.kind === "none" && <SampleNotice kind="full" batch={null} waitlistWindow={waitlistWindow} />}
    </SampleShell>
  );
}
