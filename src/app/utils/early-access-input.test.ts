import { describe, expect, test } from "vitest";

import { normalizeShopUrl, parseEarlyAccessInput } from "./early-access-input";

const INPUT = { shopUrl: "shop.getwithin.id", shopPassword: " EXAMPLE ", includeSamplers: false };

describe("parseEarlyAccessInput", () => {
  test("trims the password and adds https", () => {
    expect(parseEarlyAccessInput(INPUT)).toEqual({
      ok: true,
      settings: { shopUrl: "https://shop.getwithin.id", shopPassword: "EXAMPLE", includeSamplers: false },
    });
  });

  test("the password may wait", () => {
    expect(parseEarlyAccessInput({ ...INPUT, shopPassword: "" })).toMatchObject({ ok: true, settings: { shopPassword: null } });
  });

  test.each([{ shopUrl: "" }, { shopPassword: "x".repeat(101) }])("refuses %o", (change) => {
    expect(parseEarlyAccessInput({ ...INPUT, ...change }).ok).toBe(false);
  });
});

describe("normalizeShopUrl", () => {
  test.each([["https://shop.getwithin.id/", "https://shop.getwithin.id"], ["shop.getwithin.id/products/within", "https://shop.getwithin.id/products/within"]])("%s", (raw, url) => {
    expect(normalizeShopUrl(raw)).toBe(url);
  });

  test.each(["http://shop.getwithin.id", "javascript:alert(1)", "shop", "https://user:pw@shop.getwithin.id"])("refuses %s", (raw) => {
    expect(normalizeShopUrl(raw)).toBeNull();
  });
});
