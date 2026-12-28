import { describe, expect, test } from "vitest";

import { greetingName, type IEarlyAccessEmailContext, renderEarlyAccessEmail } from "./early-access-email";

const CONTEXT: IEarlyAccessEmailContext = {
  firstName: "Fanny",
  shopUrl: "https://shop.getwithin.id",
  shopPassword: "EXAMPLE-pass",
  opensAt: new Date("2030-02-01T03:00:00Z"),
  isSampler: false,
  unsubscribeUrl: "https://www.getwithin.id/unsubscribe/AbCdEfGhIjKlMnOpQrStUvWx",
  now: new Date("2030-02-01T03:00:00Z"),
};
const BEFORE = new Date("2030-01-30T03:00:00Z");

describe("renderEarlyAccessEmail", () => {
  test("carries the password, the shop, every step and the way out, in html and in text", () => {
    const email = renderEarlyAccessEmail(CONTEXT);

    for (const body of [email.html, email.text]) {
      for (const part of ["EXAMPLE-pass", "https://shop.getwithin.id", "Open the shop.", "Enter your password.", "Place your order.", CONTEXT.unsubscribeUrl, "first 50 orders"]) {
        expect(body).toContain(part);
      }
    }
  });

  test("says it's open from the opening minute on", () => {
    const email = renderEarlyAccessEmail(CONTEXT);

    expect(email.subject).toBe("Fanny, your early access is open");
    expect(email.text).toContain("It's open now");
    expect(email.text).not.toContain("OPENS");
  });

  test("names the opening in Jakarta time while it is still ahead", () => {
    const email = renderEarlyAccessEmail({ ...CONTEXT, now: BEFORE });

    expect(email.subject).toBe("Fanny, your early access opens today");
    expect(email.text).toContain("OPENS: Friday 1 February 2030, 10:00 WIB");
    expect(email.text).not.toContain("It's open now");
  });

  test("previews before the password and date are set", () => {
    const email = renderEarlyAccessEmail({ ...CONTEXT, shopPassword: null, opensAt: null });

    expect(email.text).toContain("Date not set yet");
    expect(email.text).toContain("Not set yet");
    expect(email.html).not.toMatch(/null|undefined|\{\w+\}/);
  });

  test("escapes a password with html in it", () => {
    expect(renderEarlyAccessEmail({ ...CONTEXT, shopPassword: "a<b>&c" }).html).toContain("a&lt;b&gt;&amp;c");
  });

  test("tells a sampler why they're getting it", () => {
    expect(renderEarlyAccessEmail({ ...CONTEXT, isSampler: true }).text).toContain("because you requested a WITHIN sample");
    expect(renderEarlyAccessEmail(CONTEXT).text).toContain("because you joined the WITHIN waitlist");
  });

  test("keeps to the house style and claims nothing pending", () => {
    for (const now of [CONTEXT.now, BEFORE]) {
      const { text } = renderEarlyAccessEmail({ ...CONTEXT, now });
      expect(text).not.toMatch(/[!—–]|BPOM|halal|certif|10%|discount/i);
    }
  });

  test("drops a name that isn't one, everywhere", () => {
    const email = renderEarlyAccessEmail({ ...CONTEXT, firstName: "win-at-evil.com" });

    expect(email.subject).toBe("Your early access to WITHIN is open");
    expect(email.html + email.text).not.toContain("evil");
  });
});

describe("greetingName", () => {
  test.each([["Fanny", "Fanny"], ["  Siti ", "Siti"], ["Nur'aini", "Nur'aini"], ["Muh.", "Muh."], ["José", "José"]])("keeps %s", (raw, name) => {
    expect(greetingName(raw)).toBe(name);
  });

  test.each([null, "", "evil.com", "https://x", "12345", "a".repeat(40), "<b>"])("drops %s", (raw) => {
    expect(greetingName(raw)).toBeNull();
  });
});
