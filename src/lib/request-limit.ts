import { createRateLimiter } from "./rate-limit";

/** Holds placed per hour from one address. Enough for a club on one Wi-Fi or a shared mobile IP, not for a script. */
export const SAMPLE_REQUESTS_PER_HOUR = 20;

/** The limiter the request action uses, so one visitor cannot hold every box in the batch. */
export function createSampleRequestLimiter() {
  return createRateLimiter({ windowMs: 60 * 60_000, maxAttempts: SAMPLE_REQUESTS_PER_HOUR });
}
