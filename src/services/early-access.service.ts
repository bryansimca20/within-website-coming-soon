import "server-only";

import { and, asc, count, eq, gt, inArray, isNotNull, isNull, lt, lte, notInArray, or, sql } from "drizzle-orm";

import { DEFAULT_SHOP_URL, type IEarlyAccessSettings } from "@/app/utils/early-access-input";
import type { IEarlyAccessLeftOut, IEarlyAccessProgress } from "@/app/utils/early-access-state";
import { normalizeEmail } from "@/app/utils/subscriber-input";
import { generateAccessToken } from "@/app/utils/token";
import { formatClosingLong, toJakartaInputValue } from "@/app/utils/waitlist-window";
import type { SampleDatabase } from "@/db/database";
import { type EarlyAccessEmail, earlyAccessEmail, type EarlyAccessRecipient, earlyAccessRecipients } from "@/db/schema";
import { SITE_URL } from "@/lib/site";

import { renderEarlyAccessEmail } from "./early-access-email";
import type { EmailOutcome, IEmailMessage } from "./email.service";
import { type IPrelaunchCustomer, SAMPLING_TAG_PREFIX } from "./shopify-customer.service";
import { WaitlistSettingsService } from "./waitlist-settings.service";

/** Everything the email says: the saved details, and when early access opens, which is set on the Waitlist page. */
export interface IEarlyAccessContent extends EarlyAccessEmail {
  opensAt: Date | null;
}

/** One person who should get the email. */
export interface IEarlyAccessMember {
  email: string;
  firstName: string | null;
  shopifyCustomerId: string;
  isSampler: boolean;
}

/** Sends one email; the real one is `EmailService.deliver`, tests pass their own. */
export type DeliverEmail = (message: IEmailMessage) => Promise<EmailOutcome>;

const SETTINGS_ID = "waitlist";

/** The unsubscribe link in previews and tests: it opens the page and changes nothing. */
export const TEST_UNSUBSCRIBE_TOKEN = "test";

/** A made-up name, so a test shows the greeting. */
export const TEST_FIRST_NAME = "Alya";

/** Resend allows ten requests a second across the whole account; half leaves room for the sampler emails. */
const PARALLEL_SENDS = 5;
const GROUP_INTERVAL_MS = 1_000;

/** People per step. A step runs in one server request, so it must end well inside the page's time limit. */
export const STEP_SIZE = 25;

/** A claim this fresh may still be running in another tab. */
const CLAIM_BUSY_MS = 60_000;

/** Resend forgets an idempotency key after 24 hours; past this a repeat could reach someone twice. */
const RETRY_WINDOW_MS = 23 * 60 * 60_000;

/** Rows per insert, well under Postgres's parameter limit. */
const INSERT_SIZE = 500;

const STOP_MESSAGE: Record<Extract<EmailOutcome, { kind: "stopped" }>["reason"], string> = {
  "daily-quota": "Resend's daily limit is used up. It resets at 07:00 Jakarta time. Press send again after that and it goes on where it stopped.",
  "monthly-quota": "Resend's monthly limit is used up. Upgrade the Resend plan, then press send again and it goes on where it stopped.",
  rate: "Resend asked us to slow down. Press send again in a minute and it goes on where it stopped.",
  refused: "Resend refused the email itself. Nobody else was sent to. Check the logs before trying again.",
};
const UNCLEAR_MESSAGE = "Resend stopped answering. Press send again in a minute: it goes on where it stopped and repeats nobody.";

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Both unsubscribe routes for one token: the page people see, and the one-click address mail apps post to. */
export function unsubscribeUrls(token: string): { page: string; oneClick: string } {
  return { page: `${SITE_URL}/unsubscribe/${token}`, oneClick: `${SITE_URL}/api/unsubscribe/${token}` };
}

/** Splits the Shopify list into who gets the email and who is left out. One address counts once. */
export function selectMembers(customers: IPrelaunchCustomer[], includeSamplers: boolean): { members: IEarlyAccessMember[]; leftOut: IEarlyAccessLeftOut } {
  const members = new Map<string, IEarlyAccessMember>();
  const leftOut: IEarlyAccessLeftOut = { notSubscribed: 0, samplers: 0, noEmail: 0 };

  for (const customer of customers) {
    const email = customer.email === null ? null : normalizeEmail(customer.email);
    const isSampler = customer.tags.some((tag) => tag.startsWith(SAMPLING_TAG_PREFIX));
    if (email === null) leftOut.noEmail += 1;
    else if (!customer.isSubscribed) leftOut.notSubscribed += 1;
    else if (isSampler && !includeSamplers) leftOut.samplers += 1;
    else if (!members.has(email)) members.set(email, { email, firstName: customer.firstName, shopifyCustomerId: customer.id, isSampler });
  }

  return { members: [...members.values()], leftOut };
}

/** Identifies exactly what a founder is looking at. It changes with every save and with the opening date. */
export function contentVersion(content: IEarlyAccessContent): string {
  return `${content.updatedAt.toISOString()}/${content.opensAt?.toISOString() ?? "no-date"}`;
}

/** The email goes out on the day early access opens (founder decision, 2026-12-28), from midnight in Jakarta. */
function hasOpeningDayArrived(opensAt: Date, now: Date): boolean {
  const day = (date: Date) => toJakartaInputValue(date).slice(0, 10);

  return day(now) >= day(opensAt);
}

/** What still has to happen before the waitlist can get the email, in the order a founder does it. Null when ready. */
export function sendBlocker(settings: IEarlyAccessContent, now: Date): string | null {
  if (settings.shopPassword === null) return "Add the shop password first.";
  if (settings.opensAt === null) return "Set the day early access opens first, on the Waitlist page.";
  if (!hasOpeningDayArrived(settings.opensAt, now)) return `Held until the opening day. Early access opens ${formatClosingLong(settings.opensAt)}, so this unlocks at 00:00 that day. Tests work now.`;

  return testBlocker(settings, now);
}

/** Why the last test no longer covers what would go out now. Null when it does. */
export function testBlocker(settings: IEarlyAccessContent, now: Date): string | null {
  if (settings.testedAt === null) return "Send yourself a test of this version first.";
  if (settings.testedOpensAt?.getTime() !== settings.opensAt?.getTime()) return "The early access date changed after your test. Send yourself a new test first.";
  // Once the shop opens the email says so instead of naming the date, which nobody has seen in a test yet.
  if (settings.opensAt !== null && settings.opensAt <= now && settings.testedAt < settings.opensAt) return "The opening time has passed, so the wording changed. Send yourself a new test first.";

  return null;
}

/** The early access email: its settings, who has had it, and the send itself. */
export class EarlyAccessService {
  /** The saved settings, or the starting ones before the first save, with the opening date from the Waitlist page. */
  static async settings(db: SampleDatabase): Promise<IEarlyAccessContent> {
    const [[row], opensAt] = await Promise.all([db.select().from(earlyAccessEmail).where(eq(earlyAccessEmail.id, SETTINGS_ID)), WaitlistSettingsService.closesAt(db)]);
    const saved = row ?? { id: SETTINGS_ID, shopUrl: DEFAULT_SHOP_URL, shopPassword: null, includeSamplers: false, testedAt: null, testedOpensAt: null, testedTo: null, updatedAt: new Date(0) };

    return { ...saved, opensAt };
  }

  /** Saves the settings. A change to what the email says clears the test, so the new version has to be tested. */
  static async saveSettings(db: SampleDatabase, next: IEarlyAccessSettings, now: Date): Promise<void> {
    const current = await EarlyAccessService.settings(db);
    const isSameEmail = current.shopUrl === next.shopUrl && current.shopPassword === next.shopPassword;
    const values = { ...next, updatedAt: now, ...(isSameEmail ? {} : { testedAt: null, testedOpensAt: null, testedTo: null }) };

    await db.insert(earlyAccessEmail).values({ id: SETTINGS_ID, ...values }).onConflictDoUpdate({ target: earlyAccessEmail.id, set: values });
  }

  /** Records a delivered test, unless the settings changed while it was on its way. */
  static async markTested(db: SampleDatabase, tested: IEarlyAccessContent, email: string, now: Date): Promise<void> {
    await db
      .update(earlyAccessEmail)
      .set({ testedAt: now, testedOpensAt: tested.opensAt, testedTo: email })
      .where(and(eq(earlyAccessEmail.id, SETTINGS_ID), eq(earlyAccessEmail.updatedAt, tested.updatedAt)));
  }

  /** The email as one person would get it. */
  static render(settings: IEarlyAccessContent, person: { firstName: string | null; isSampler: boolean; token: string }, now: Date) {
    return renderEarlyAccessEmail({
      firstName: person.firstName,
      isSampler: person.isSampler,
      shopUrl: settings.shopUrl,
      shopPassword: settings.shopPassword,
      opensAt: settings.opensAt,
      unsubscribeUrl: unsubscribeUrls(person.token).page,
      now,
    });
  }

  /** The complete message for one address, with the headers that give mail apps their own unsubscribe button. */
  static buildMessage(settings: IEarlyAccessContent, person: { email: string; firstName: string | null; isSampler: boolean; token: string }, now: Date): IEmailMessage {
    return {
      to: person.email,
      ...EarlyAccessService.render(settings, person, now),
      headers: { "List-Unsubscribe": `<${unsubscribeUrls(person.token).oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    };
  }

  /** Sends that never got a clear answer and are too old to repeat. */
  private static isUnconfirmed(now: Date) {
    return and(eq(earlyAccessRecipients.status, "sending"), lte(earlyAccessRecipients.attemptStartedAt, new Date(now.getTime() - RETRY_WINDOW_MS)));
  }

  /** How many of these members still need it, and how the rest went. */
  static async progress(db: SampleDatabase, members: IEarlyAccessMember[], now: Date): Promise<IEarlyAccessProgress> {
    const rows = await db
      .select({
        email: earlyAccessRecipients.email,
        status: earlyAccessRecipients.status,
        isUnconfirmed: sql<boolean>`coalesce(${EarlyAccessService.isUnconfirmed(now)}, false)`,
        hasLeft: sql<boolean>`${earlyAccessRecipients.unsubscribedAt} is not null`,
      })
      .from(earlyAccessRecipients)
      .orderBy(asc(earlyAccessRecipients.email));
    const finished = new Set(rows.filter((row) => row.status === "sent" || row.status === "refused" || row.isUnconfirmed || row.hasLeft).map((row) => row.email));

    return {
      remaining: members.filter((member) => !finished.has(member.email)).length,
      sent: rows.filter((row) => row.status === "sent").length,
      refused: rows.filter((row) => row.status === "refused").map((row) => row.email),
      unconfirmed: rows.filter((row) => row.isUnconfirmed).map((row) => row.email),
    };
  }

  /** Lines everyone up for the send. Repeatable: people already sent to keep their row, and anyone who left the list drops out. */
  static async queue(db: SampleDatabase, members: IEarlyAccessMember[]): Promise<void> {
    const emails = members.map((member) => member.email);
    await db.transaction(async (tx) => {
      await tx.delete(earlyAccessRecipients).where(
        and(eq(earlyAccessRecipients.status, "queued"), isNull(earlyAccessRecipients.unsubscribedAt), emails.length === 0 ? undefined : notInArray(earlyAccessRecipients.email, emails))
      );
      // An unclear send to someone who has left since is never repeated: with its start cleared it reads as unconfirmed.
      await tx
        .update(earlyAccessRecipients)
        .set({ attemptStartedAt: new Date(0) })
        .where(and(eq(earlyAccessRecipients.status, "sending"), emails.length === 0 ? undefined : notInArray(earlyAccessRecipients.email, emails)));
      for (let start = 0; start < members.length; start += INSERT_SIZE) {
        await tx
          .insert(earlyAccessRecipients)
          .values(
            members.slice(start, start + INSERT_SIZE).map((member) => ({
              email: member.email,
              firstName: member.firstName,
              shopifyCustomerId: member.shopifyCustomerId,
              isSampler: member.isSampler,
              unsubscribeToken: generateAccessToken(),
            }))
          )
          .onConflictDoNothing({ target: earlyAccessRecipients.email });
      }
    });
  }

  /** Still to send: waiting, or an unclear send that can be repeated under the same key. */
  private static isSendable(now: Date) {
    return and(
      isNull(earlyAccessRecipients.unsubscribedAt),
      or(
        eq(earlyAccessRecipients.status, "queued"),
        and(
          eq(earlyAccessRecipients.status, "sending"),
          lt(earlyAccessRecipients.claimedAt, new Date(now.getTime() - CLAIM_BUSY_MS)),
          gt(earlyAccessRecipients.attemptStartedAt, new Date(now.getTime() - RETRY_WINDOW_MS))
        )
      )
    );
  }

  /** Takes the next people for this step. Two tabs pressing send at once never get the same person. */
  private static async claim(db: SampleDatabase, now: Date): Promise<EarlyAccessRecipient[]> {
    return db.transaction(async (tx) => {
      const next = await tx
        .select({ id: earlyAccessRecipients.id })
        .from(earlyAccessRecipients)
        .where(EarlyAccessService.isSendable(now))
        .orderBy(asc(earlyAccessRecipients.createdAt), asc(earlyAccessRecipients.id))
        .limit(STEP_SIZE)
        .for("update", { skipLocked: true });
      if (next.length === 0) return [];

      return tx
        .update(earlyAccessRecipients)
        .set({
          status: "sending",
          claimedAt: now,
          // A retry of an unclear send keeps its first start: that is when Resend's 24 hours began.
          attemptStartedAt: sql`case when ${earlyAccessRecipients.status} = 'sending' then ${earlyAccessRecipients.attemptStartedAt} else ${now.toISOString()}::timestamptz end`,
        })
        .where(inArray(earlyAccessRecipients.id, next.map((row) => row.id)))
        .returning();
    });
  }

  /** Writes down what happened to one person. Returns the reason to stop, if there is one. */
  private static async record(db: SampleDatabase, person: EarlyAccessRecipient, outcome: EmailOutcome): Promise<string | null> {
    const row = eq(earlyAccessRecipients.id, person.id);
    switch (outcome.kind) {
      case "sent":
        await db.update(earlyAccessRecipients).set({ status: "sent", sentAt: new Date(), resendId: outcome.id, error: null }).where(row);
        return null;
      case "duplicate":
        await db.update(earlyAccessRecipients).set({ status: "sent", sentAt: person.attemptStartedAt, error: null }).where(row);
        return null;
      case "bad-address":
        await db.update(earlyAccessRecipients).set({ status: "refused", error: outcome.message }).where(row);
        return null;
      case "stopped":
        // Definitely not sent: back in line, under a new key since Resend may remember the refused one.
        await db.update(earlyAccessRecipients).set({ status: "queued", attempt: person.attempt + 1, error: outcome.reason }).where(row);
        return STOP_MESSAGE[outcome.reason];
      case "unknown":
        return UNCLEAR_MESSAGE;
    }
  }

  /** Puts claimed people nobody tried to send to back in line. An earlier unclear send stays as it was. */
  private static async release(db: SampleDatabase, people: EarlyAccessRecipient[], now: Date): Promise<void> {
    const untouched = people.filter((person) => person.attemptStartedAt?.getTime() === now.getTime()).map((person) => person.id);
    if (untouched.length > 0) {
      await db.update(earlyAccessRecipients).set({ status: "queued" }).where(inArray(earlyAccessRecipients.id, untouched));
    }
  }

  /** Sends to the next people in line and reports how far it got. The admin page calls it until nobody is left. */
  static async sendStep(db: SampleDatabase, settings: IEarlyAccessContent, deliver: DeliverEmail, now: Date, intervalMs: number = GROUP_INTERVAL_MS): Promise<{ sent: number; waiting: number; stopped: string | null }> {
    const people = await EarlyAccessService.claim(db, now);
    let sent = 0;
    let stopped: string | null = null;

    for (let start = 0; start < people.length && stopped === null; start += PARALLEL_SENDS) {
      const group = people.slice(start, start + PARALLEL_SENDS);
      const pause = wait(intervalMs);
      const reasons = await Promise.all(
        group.map(async (person) => {
          const message = EarlyAccessService.buildMessage(settings, { ...person, token: person.unsubscribeToken }, now);
          const outcome = await deliver({ ...message, idempotencyKey: `early-access/${person.id}/${person.attempt}` });
          if (outcome.kind === "sent" || outcome.kind === "duplicate") sent += 1;
          return EarlyAccessService.record(db, person, outcome);
        })
      );
      stopped = reasons.find((reason) => reason !== null) ?? null;
      if (stopped === null) await pause;
      else await EarlyAccessService.release(db, people.slice(start + PARALLEL_SENDS), now);
    }

    const [{ waiting }] = await db
      .select({ waiting: count() })
      .from(earlyAccessRecipients)
      .where(and(isNull(earlyAccessRecipients.unsubscribedAt), or(eq(earlyAccessRecipients.status, "queued"), and(eq(earlyAccessRecipients.status, "sending"), gt(earlyAccessRecipients.attemptStartedAt, new Date(now.getTime() - RETRY_WINDOW_MS))))));
    // People left, but every one is an unclear send too fresh to repeat.
    if (people.length === 0 && waiting > 0 && stopped === null) stopped = UNCLEAR_MESSAGE;

    return { sent, waiting, stopped };
  }

  /** Whether this link belongs to someone, and whether they already left. Null for an unknown token. */
  static async findByToken(db: SampleDatabase, token: string): Promise<EarlyAccessRecipient | null> {
    const [row] = await db.select().from(earlyAccessRecipients).where(eq(earlyAccessRecipients.unsubscribeToken, token));

    return row ?? null;
  }

  /**
   * Takes one person off the list: here first, so no later send reaches them even if Shopify is down, then in
   * Shopify. Repeating it changes nothing. False only for an unknown token.
   */
  static async unsubscribe(db: SampleDatabase, token: string, unsubscribeInShopify: (customerId: string) => Promise<boolean>, now: Date): Promise<boolean> {
    const person = await EarlyAccessService.findByToken(db, token);
    if (person === null) return false;

    if (person.unsubscribedAt === null) {
      await db.update(earlyAccessRecipients).set({ unsubscribedAt: now }).where(eq(earlyAccessRecipients.id, person.id));
    }
    if (person.shopifyUnsubscribedAt === null && (await unsubscribeInShopify(person.shopifyCustomerId))) {
      await db.update(earlyAccessRecipients).set({ shopifyUnsubscribedAt: now }).where(eq(earlyAccessRecipients.id, person.id));
    }

    return true;
  }

  /** Tells Shopify about unsubscribes it missed. Run by the daily cron. Returns how many went through. */
  static async retryUnsubscribes(db: SampleDatabase, unsubscribeInShopify: (customerId: string) => Promise<boolean>, now: Date): Promise<number> {
    const missed = await db
      .select()
      .from(earlyAccessRecipients)
      .where(and(isNotNull(earlyAccessRecipients.unsubscribedAt), isNull(earlyAccessRecipients.shopifyUnsubscribedAt)));
    let done = 0;
    for (const person of missed) {
      if (!(await unsubscribeInShopify(person.shopifyCustomerId))) continue;
      await db.update(earlyAccessRecipients).set({ shopifyUnsubscribedAt: now }).where(eq(earlyAccessRecipients.id, person.id));
      done += 1;
    }

    return done;
  }
}
