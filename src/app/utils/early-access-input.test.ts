import { describe, expect, test } from "vitest";

import { normalizeShopUrl, parseEarlyAccessInput } from "./early-access-input";

const INPUT = { shopUrl: "shop.getwithin.id", shopPassword: " EXAMPLE ", opensAt: "2030-02-01T10:00", includeSamplers: false };

describe("parseEarlyAccessInput", () => {
  test("reads the opening as Jakarta time, trims the password and adds https", () => {
    expect(parseEarlyAccessInput(INPUT)).toEqual({
      ok: true,
      settings: { shopUrl: "https://shop.getwithin.id", shopPassword: "EXAMPLE", opensAt: new Date("2030-02-01T03:00:00Z"), includeSamplers: false },
    });
  });

  test("the password and date may wait", () => {
    expect(parseEarlyAccessInput({ ...INPUT, shopPassword: "", opensAt: "" })).toMatchObject({ ok: true, settings: { shopPassword: null, opensAt: null } });
  });

  test.each([{ shopUrl: "" }, { shopPassword: "x".repeat(101) }, { opensAt: "2030-02-31T10:00" }, { opensAt: "soon" }])("refuses %o", (change) => {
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
