import { useSyncExternalStore } from "react";

import { type IWaitlistWindow, isWaitlistClosed } from "@/app/utils/waitlist-window";

/** Often enough that an open tab closes within seconds of the date. */
const CHECK_EVERY_MS = 10_000;

function subscribe(onCheck: () => void): () => void {
  const timer = setInterval(onCheck, CHECK_EVERY_MS);

  return () => clearInterval(timer);
}

/**
 * Whether the waitlist is closed right now. The homepage is cached, so the visitor's own clock decides what it shows;
 * the server decides whether a signup is taken.
 */
export function useWaitlistClosed({ closesAt, isClosed }: IWaitlistWindow): boolean {
  return useSyncExternalStore(
    subscribe,
    () => isWaitlistClosed(closesAt === null ? null : new Date(closesAt), new Date()),
    () => isClosed
  );
}
