import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SampleShell } from "@/components/sample/SampleShell";
import { WaitlistUnsubscribe } from "@/components/waitlist/WaitlistUnsubscribe";
import { db } from "@/db/client";
import { EarlyAccessService, TEST_UNSUBSCRIBE_TOKEN } from "@/services/early-access.service";

export const dynamic = "force-dynamic";

/** Reached only from an email: out of search results. */
export const metadata: Metadata = {
  title: "Unsubscribe",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};

const TOKEN_PATTERN = /^[A-Za-z0-9]{24}$/;

/** The way off the waitlist, linked from every early access email. */
export default async function UnsubscribePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ done?: string }> }) {
  const [{ token }, { done }] = await Promise.all([params, searchParams]);
  const isTest = token === TEST_UNSUBSCRIBE_TOKEN;
  if (!isTest && !TOKEN_PATTERN.test(token)) notFound();

  const person = isTest ? null : await EarlyAccessService.findByToken(db, token);
  if (!isTest && person === null) notFound();

  return (
    <SampleShell>
      <WaitlistUnsubscribe token={token} isTest={isTest} isDone={isTest ? done === "1" : person?.unsubscribedAt != null} />
    </SampleShell>
  );
}
