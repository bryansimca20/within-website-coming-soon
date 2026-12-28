import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import type { SampleDatabase } from "@/db/database";
import { earlyAccessRecipients } from "@/db/schema";

import { makeTestDb } from "../../test/sample-db";
import { contentVersion, EarlyAccessService, type IEarlyAccessContent, type IEarlyAccessMember, selectMembers, sendBlocker, testBlocker } from "./early-access.service";
import type { EmailOutcome, IEmailMessage } from "./email.service";
import type { IPrelaunchCustomer } from "./shopify-customer.service";
import { WaitlistSettingsService } from "./waitlist-settings.service";

const NOW = new Date("2030-02-01T03:00:00Z");
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const SETTINGS = { shopUrl: "https://shop.getwithin.id", shopPassword: "EXAMPLE" };

const customer = (email: string | null, change: Partial<IPrelaunchCustomer> = {}): IPrelaunchCustomer => ({ id: `gid://${email}`, firstName: "Fanny", email, tags: ["prelaunch"], isSubscribed: true, ...change });
const crowd = (size: number): IEarlyAccessMember[] =>
  Array.from({ length: size }, (_, index) => ({ email: `p${String(index).padStart(3, "0")}@example.com`, firstName: "Fanny", shopifyCustomerId: `gid://${index}`, isSampler: false }));

let db: SampleDatabase;
let close: () => Promise<void>;
let settings: IEarlyAccessContent;
let outbox: IEmailMessage[];

/** Resend's stand-in: keeps what it accepted, honours keys, and answers as told for some addresses. */
function resend(answer: (message: IEmailMessage, nth: number) => EmailOutcome | null = () => null) {
  let calls = 0;
  return async (message: IEmailMessage): Promise<EmailOutcome> => {
    calls += 1;
    const special = answer(message, calls);
    if (special !== null) return special;
    if (!outbox.some((sent) => sent.idempotencyKey === message.idempotencyKey)) outbox.push(message);
    return { kind: "sent", id: "re_1" };
  };
}
const step = (deliver: ReturnType<typeof resend>, now = NOW) => EarlyAccessService.sendStep(db, settings, deliver, now, 0);
const addresses = () => outbox.map((message) => message.to);

beforeEach(async () => {
  const made = await makeTestDb();
  db = made.db;
  close = () => made.pg.close();
  outbox = [];
  // The waitlist closed two days before early access opens.
  await WaitlistSettingsService.setClosesAt(db, later(-2 * 24 * 60), later(-3 * 24 * 60));
  await WaitlistSettingsService.setOpensAt(db, NOW, later(-3 * 24 * 60));
  await EarlyAccessService.saveSettings(db, SETTINGS, NOW);
  settings = await EarlyAccessService.settings(db);
});
afterEach(() => close());

describe("selectMembers", () => {
  const customers = [
    customer("a@example.com"),
    customer("A@Example.com "),
    customer("left@example.com", { isSubscribed: false }),
    customer("sampler@example.com", { tags: ["prelaunch", "sampling-b01"] }),
    customer("sampler-no@example.com", { tags: ["prelaunch", "sampling-b01"], isSubscribed: false }),
    customer(null),
  ];

  test("keeps subscribed people once each and counts the rest by reason", () => {
    const { members, leftOut } = selectMembers(customers);

    expect(members.map((member) => member.email)).toEqual(["a@example.com", "sampler@example.com"]);
    expect(leftOut).toEqual({ notSubscribed: 2, noEmail: 1 });
  });

  test("includes samplers who are subscribed, and marks them for their own footer", () => {
    expect(selectMembers(customers).members.map((member) => [member.email, member.isSampler])).toEqual([["a@example.com", false], ["sampler@example.com", true]]);
  });
});

describe("settings", () => {
  test("a test counts until the email's words change", async () => {
    expect(sendBlocker(settings, NOW)).toMatch(/test/);
    await EarlyAccessService.markTested(db, settings, "bryan@example.com", NOW);
    expect(sendBlocker(await EarlyAccessService.settings(db), NOW)).toBeNull();

    await EarlyAccessService.saveSettings(db, SETTINGS, later(1));
    expect(sendBlocker(await EarlyAccessService.settings(db), later(1))).toBeNull();

    await EarlyAccessService.saveSettings(db, { ...SETTINGS, shopPassword: "OTHER" }, later(2));
    expect(sendBlocker(await EarlyAccessService.settings(db), later(2))).toMatch(/test/);
  });

  test("held until midnight in Jakarta on the opening day, however early it was tested", () => {
    // NOW is 10:00 on 1 February in Jakarta.
    const tested = { ...settings, testedAt: later(-3 * 24 * 60), testedOpensAt: NOW };
    expect(sendBlocker(tested, later(-24 * 60))).toMatch(/Held until the opening day.*Friday 1 February 2030, 10:00 WIB/);
    expect(sendBlocker(tested, later(-10 * 60 - 1))).toMatch(/Held/);
    expect(sendBlocker(tested, later(-10 * 60))).toBeNull();
    expect(testBlocker(tested, later(-24 * 60))).toBeNull();
  });

  test("moving the opening date on the Waitlist page asks for a new test and stops a page that shows the old one", async () => {
    await EarlyAccessService.markTested(db, settings, "bryan@example.com", NOW);
    const before = await EarlyAccessService.settings(db);
    await WaitlistSettingsService.setOpensAt(db, later(60), NOW);
    const after = await EarlyAccessService.settings(db);

    expect(after.opensAt).toEqual(later(60));
    expect(contentVersion(after)).not.toBe(contentVersion(before));
    expect(sendBlocker(after, later(1))).toMatch(/date changed/);
    await EarlyAccessService.markTested(db, after, "bryan@example.com", later(1));
    expect(sendBlocker(await EarlyAccessService.settings(db), later(1))).toBeNull();
  });

  test("a test that was on its way while the email changed does not count", async () => {
    await EarlyAccessService.saveSettings(db, { ...SETTINGS, shopPassword: "OTHER" }, later(1));
    await EarlyAccessService.markTested(db, settings, "bryan@example.com", later(2));

    expect((await EarlyAccessService.settings(db)).testedAt).toBeNull();
  });

  test("password, date and a test of the wording that goes out all come first", () => {
    expect(sendBlocker({ ...settings, shopPassword: null }, NOW)).toMatch(/password/);
    expect(sendBlocker({ ...settings, opensAt: null }, NOW)).toMatch(/day early access opens/);
    const testedBeforeOpening = { ...settings, opensAt: later(60), testedAt: NOW, testedOpensAt: later(60) };
    expect(sendBlocker(testedBeforeOpening, later(30))).toBeNull();
    expect(sendBlocker(testedBeforeOpening, later(61))).toMatch(/wording changed/);
  });
});

describe("sending", () => {
  test("reaches everyone once, in steps, and a second press reaches nobody", async () => {
    const members = crowd(60);
    await EarlyAccessService.queue(db, members);
    const deliver = resend();
    expect(await step(deliver)).toEqual({ sent: 25, waiting: 35, stopped: null });
    expect(await step(deliver)).toEqual({ sent: 25, waiting: 10, stopped: null });
    expect(await step(deliver)).toEqual({ sent: 10, waiting: 0, stopped: null });

    await EarlyAccessService.queue(db, members);
    expect(await step(deliver)).toEqual({ sent: 0, waiting: 0, stopped: null });
    expect(new Set(addresses()).size).toBe(60);
    expect(addresses()).toHaveLength(60);
    expect(await EarlyAccessService.progress(db, members, NOW)).toEqual({ remaining: 0, sent: 60, refused: [], unconfirmed: [] });
  });

  test("two tabs at once share the list instead of doubling it", async () => {
    await EarlyAccessService.queue(db, crowd(40));
    const deliver = resend();
    await Promise.all([step(deliver), step(deliver)]);

    expect(addresses()).toHaveLength(40);
    expect(new Set(addresses()).size).toBe(40);
  });

  test("a used-up daily limit stops it, and the next day goes on with the rest", async () => {
    const members = crowd(20);
    await EarlyAccessService.queue(db, members);
    const limited = await step(resend((_message, nth) => (nth > 7 ? { kind: "stopped", reason: "daily-quota" } : null)));
    expect(limited).toMatchObject({ sent: 7, waiting: 13 });
    expect(limited.stopped).toMatch(/daily limit/);

    expect((await EarlyAccessService.progress(db, members, later(1))).remaining).toBe(13);
    expect(await step(resend(), later(24 * 60))).toEqual({ sent: 13, waiting: 0, stopped: null });
    expect(new Set(addresses()).size).toBe(20);
    expect(addresses()).toHaveLength(20);
  });

  test("an unclear send is repeated under the same key, so it can't arrive twice", async () => {
    await EarlyAccessService.queue(db, crowd(1));
    // Resend took it, but the answer never came back.
    const lost = await step(resend((message) => { outbox.push(message); return { kind: "unknown" }; }));
    expect(lost).toMatchObject({ sent: 0, waiting: 1 });
    expect(lost.stopped).not.toBeNull();

    // Straight away it may still be running, so nothing is repeated.
    expect((await step(resend(), later(0.5))).sent).toBe(0);
    expect(await step(resend(), later(2))).toEqual({ sent: 1, waiting: 0, stopped: null });
    expect(outbox).toHaveLength(1);
  });

  test("an unclear send past Resend's 24 hours is shown to the founder, never repeated", async () => {
    const members = crowd(1);
    await EarlyAccessService.queue(db, members);
    await step(resend(() => ({ kind: "unknown" })));
    // A retry in between must not restart the 24 hours.
    await step(resend(() => ({ kind: "unknown" })), later(20 * 60));

    expect((await step(resend(), later(24 * 60))).sent).toBe(0);
    expect(await EarlyAccessService.progress(db, members, later(24 * 60))).toMatchObject({ remaining: 0, unconfirmed: ["p000@example.com"] });
    expect(outbox).toHaveLength(0);
  });

  test("a refusal gets a new key; a used key with other words counts as sent", async () => {
    await EarlyAccessService.queue(db, crowd(1));
    const keys: Array<string | undefined> = [];
    await step(resend((message) => { keys.push(message.idempotencyKey); return { kind: "stopped", reason: "refused" }; }));
    const second = await step(resend((message) => { keys.push(message.idempotencyKey); return { kind: "duplicate" }; }), later(1));

    expect(second).toEqual({ sent: 1, waiting: 0, stopped: null });
    expect(new Set(keys).size).toBe(2);
  });

  test("one bad address is set aside and the rest still go", async () => {
    const members = crowd(3);
    await EarlyAccessService.queue(db, members);
    const result = await step(resend((message) => (message.to === "p001@example.com" ? { kind: "bad-address", message: "Invalid `to` field." } : null)));

    expect(result).toEqual({ sent: 2, waiting: 0, stopped: null });
    expect(await EarlyAccessService.progress(db, members, NOW)).toMatchObject({ remaining: 0, sent: 2, refused: ["p001@example.com"] });
  });

  test("someone who unsubscribed in Shopify after a stop drops out of the queue", async () => {
    await EarlyAccessService.queue(db, crowd(3));
    await EarlyAccessService.queue(db, crowd(3).slice(1));
    await step(resend());

    expect(addresses().sort()).toEqual(["p001@example.com", "p002@example.com"]);
  });

  test("an unclear send is not repeated to someone who has left since", async () => {
    await EarlyAccessService.queue(db, crowd(2));
    await step(resend(() => ({ kind: "unknown" })));
    await EarlyAccessService.queue(db, crowd(2).slice(1));
    await step(resend(), later(2));

    expect(addresses()).toEqual(["p001@example.com"]);
  });

  test("every email has its own way out, for people and for mail apps", async () => {
    await EarlyAccessService.queue(db, crowd(2));
    await step(resend());
    const rows = await db.select().from(earlyAccessRecipients);

    for (const message of outbox) {
      const token = rows.find((row) => row.email === message.to)?.unsubscribeToken;
      expect(message.html).toContain(`/unsubscribe/${token}`);
      expect(message.headers).toEqual({ "List-Unsubscribe": expect.stringContaining(`/api/unsubscribe/${token}>`), "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
    }
  });
});

describe("unsubscribe", () => {
  const tokenOf = async (email: string) => (await db.select().from(earlyAccessRecipients).where(eq(earlyAccessRecipients.email, email)))[0].unsubscribeToken;

  test("tells Shopify once and is safe to repeat", async () => {
    await EarlyAccessService.queue(db, crowd(1));
    await step(resend());
    const told: string[] = [];
    const shopify = async (id: string) => { told.push(id); return true; };
    const token = await tokenOf("p000@example.com");

    expect(await EarlyAccessService.unsubscribe(db, token, shopify, NOW)).toBe(true);
    expect(await EarlyAccessService.unsubscribe(db, token, shopify, NOW)).toBe(true);
    expect(told).toEqual(["gid://0"]);
    expect(await EarlyAccessService.unsubscribe(db, "nobody", shopify, NOW)).toBe(false);
  });

  test("holds even while Shopify is down, and the cron tells Shopify later", async () => {
    const members = crowd(1);
    await EarlyAccessService.queue(db, members);
    await EarlyAccessService.unsubscribe(db, await tokenOf("p000@example.com"), async () => false, NOW);
    await EarlyAccessService.queue(db, members);

    expect(await step(resend())).toEqual({ sent: 0, waiting: 0, stopped: null });
    expect((await EarlyAccessService.progress(db, members, NOW)).remaining).toBe(0);
    expect(await EarlyAccessService.retryUnsubscribes(db, async () => true, NOW)).toBe(1);
    expect(await EarlyAccessService.retryUnsubscribes(db, async () => true, NOW)).toBe(0);
  });
});
