import type { ReactNode } from "react";

import type { IEarlyAccessLeftOut, IEarlyAccessProgress } from "@/app/utils/early-access-state";

interface AdminEarlyAccessAudienceProps {
  progress: IEarlyAccessProgress;
  leftOut: IEarlyAccessLeftOut;
}

function AudienceStat({ label, value, children }: { label: string; value: number; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 border-wi-line px-5 py-4 not-first:border-t sm:not-first:border-t-0 sm:not-first:border-l">
      <dt className="text-xs text-wi-ink-500">{label}</dt>
      <dd className="m-0 text-h2 leading-tight font-medium tracking-[-0.02em] text-wi-black tabular-nums">{value}</dd>
      <p className="m-0 text-xs leading-[18px] text-wi-ink-500">{children}</p>
    </div>
  );
}

/** The addresses that need a founder's eye, under one line on why. */
function AddressList({ title, emails }: { title: string; emails: string[] }) {
  if (emails.length === 0) return null;

  return (
    <div className="flex flex-col gap-1 border-t border-wi-line px-5 py-4">
      <p className="m-0 text-sm font-medium text-wi-black">{title}</p>
      <p className="m-0 text-sm break-words text-wi-ink-500">{emails.join(", ")}</p>
    </div>
  );
}

/** Who gets the email, who has it, and who is left out and why. */
export function AdminEarlyAccessAudience({ progress, leftOut }: AdminEarlyAccessAudienceProps) {
  const reasons = [
    leftOut.notSubscribed > 0 ? `${leftOut.notSubscribed} not subscribed` : null,
    leftOut.samplers > 0 ? `${leftOut.samplers} from samples only` : null,
    leftOut.noEmail > 0 ? `${leftOut.noEmail} without an email` : null,
  ].filter((reason) => reason !== null);

  return (
    <section aria-label="Who gets it" className="rounded-[var(--wi-radius-card)] bg-wi-paper shadow-[var(--wi-shadow-card)]">
      <dl className="m-0 grid sm:grid-cols-3">
        <AudienceStat label="Will get it" value={progress.remaining}>Subscribed in Shopify, not sent yet</AudienceStat>
        <AudienceStat label="Already sent" value={progress.sent}>They won&apos;t get it twice</AudienceStat>
        <AudienceStat label="Left out" value={leftOut.notSubscribed + leftOut.samplers + leftOut.noEmail}>{reasons.length === 0 ? "Nobody" : reasons.join(", ")}</AudienceStat>
      </dl>
      <AddressList title="Resend can't send to these. Check the spelling in Shopify." emails={progress.refused} />
      <AddressList title="These may or may not have arrived. Look them up in Resend; they won't be sent again from here." emails={progress.unconfirmed} />
    </section>
  );
}
