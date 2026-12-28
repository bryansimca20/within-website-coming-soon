import { useSyncExternalStore } from "react";

import { type IWaitlistWindow, isWaitlistClosed } from "@/app/utils/waitlist-window";

/** One tick a second, so the countdown and the closed page change together. */
const CHECK_EVERY_MS = 1_000;

/** Calls back once a second. React re-renders only when the value read from the clock changed. */
export function subscribeToClock(onCheck: () => void): () => void {
  const timer = setInterval(onCheck, CHECK_EVERY_MS);

  return () => clearInterval(timer);
}

/**
 * Whether the waitlist is closed right now. The homepage is cached, so the visitor's own clock decides what it shows;
 * the server decides whether a signup is taken.
 */
export function useWaitlistClosed({ closesAt, isClosed }: IWaitlistWindow): boolean {
  return useSyncExternalStore(
    subscribeToClock,
    () => isWaitlistClosed(closesAt === null ? null : new Date(closesAt), new Date()),
    () => isClosed
  );
}
