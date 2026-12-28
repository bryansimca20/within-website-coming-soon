/** Saving the email's details: an error to show, a confirmation, or nothing yet. */
export type EarlyAccessSaveState = { error: string } | { saved: true } | null;

/** One test send: an error to show, or the address it went to. */
export type EarlyAccessTestState = { error: string } | { sentTo: string } | null;

/** The founder confirmed the send: the run may start, or the reason it can't. */
export type EarlyAccessStartResult = { ok: true } | { ok: false; message: string };

/** One step of a running send: how many went out, how many are left, and why it stopped if it did. */
export type EarlyAccessStepResult = { sent: number; remaining: number; stopped: string | null };

/** How the send stands, as the admin page shows it. */
export interface IEarlyAccessProgress {
  /** People who will get it on the next press. */
  remaining: number;
  sent: number;
  /** Addresses Resend will not send to. */
  refused: string[];
  /** Sends with no clear answer that are too old to repeat safely. */
  unconfirmed: string[];
}

/** Everyone on the Shopify list who is left out, by reason. */
export interface IEarlyAccessLeftOut {
  /** Never agreed to marketing email, or unsubscribed since. */
  notSubscribed: number;
  /** Came only through a sample request, while samplers are not included. */
  samplers: number;
  noEmail: number;
}
