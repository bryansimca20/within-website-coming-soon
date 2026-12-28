import { useSyncExternalStore } from "react";

import { secondsUntil } from "@/app/utils/waitlist-window";

import { subscribeToClock } from "./use-waitlist-closed";

/** Whole seconds left until the waitlist closes. Null in the server's HTML: the page is cached, so only the browser knows the time. */
export function useWaitlistCountdown(closesAt: string): number | null {
  return useSyncExternalStore(
    subscribeToClock,
    () => secondsUntil(new Date(closesAt), new Date()),
    () => null
  );
}
