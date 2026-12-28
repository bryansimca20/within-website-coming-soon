import { afterEach, describe, expect, test, vi } from "vitest";

import { classifyListErrors, ShopifyCustomerService, SubscribeOutcome } from "./shopify-customer.service";

const CONSENTED_AT = "2026-07-20T00:00:00.000Z";

describe("ShopifyCustomerService.buildCustomerInput", () => {
  test("subscribes the address and tags it for launch-day segmentation", () => {
    const input = ShopifyCustomerService.buildCustomerInput({
      firstName: "Bryan",
      lastName: "Simca",
      email: "bryan@example.com",
      instagramHandle: null,
      consentedAt: CONSENTED_AT,
    });

    expect(input).toEqual({
      firstName: "Bryan",
      lastName: "Simca",
      email: "bryan@example.com",
      tags: ["prelaunch", "coming-soon"],
      emailMarketingConsent: {
        marketingState: "SUBSCRIBED",
        marketingOptInLevel: "SINGLE_OPT_IN",
        consentUpdatedAt: CONSENTED_AT,
      },
    });
  });

  test("a sampler who skipped the launch email is saved without marketing consent", () => {
    const input = ShopifyCustomerService.buildCustomerInput({
      firstName: "Bryan",
      lastName: null,
      email: "bryan@example.com",
      instagramHandle: null,
      consentedAt: null,
      extraTags: ["sampling-b01"],
    });

    expect(input.emailMarketingConsent).toBeUndefined();
    expect(input.tags).toEqual(["prelaunch", "coming-soon", "sampling-b01"]);
  });

  test("omits the metafields key entirely when no handle was given", () => {
    const input = ShopifyCustomerService.buildCustomerInput({
      firstName: "Bryan",
      lastName: "Simca",
      email: "bryan@example.com",
      instagramHandle: null,
      consentedAt: CONSENTED_AT,
    });

    expect(input).not.toHaveProperty("metafields");
  });

  test("attaches the handle as a custom.instagram_handle metafield", () => {
    const input = ShopifyCustomerService.buildCustomerInput({
      firstName: "Bryan",
      lastName: "Simca",
      email: "bryan@example.com",
      instagramHandle: "within.id",
      consentedAt: CONSENTED_AT,
    });

    expect(input.metafields).toEqual([
      {
        namespace: "custom",
        key: "instagram_handle",
        type: "single_line_text_field",
        value: "within.id",
      },
    ]);
  });

  test("sets firstName and lastName on the customer", () => {
    const input = ShopifyCustomerService.buildCustomerInput({
      firstName: "Bryan",
      lastName: "Simca",
      email: "bryan@example.com",
      instagramHandle: null,
      consentedAt: CONSENTED_AT,
    });

    expect(input.firstName).toBe("Bryan");
    expect(input.lastName).toBe("Simca");
  });

  test("omits lastName entirely for a single-token name", () => {
    const input = ShopifyCustomerService.buildCustomerInput({
      firstName: "Cher",
      lastName: null,
      email: "cher@example.com",
      instagramHandle: null,
      consentedAt: CONSENTED_AT,
    });

    expect(input.firstName).toBe("Cher");
    expect(input).not.toHaveProperty("lastName");
  });
});

describe("ShopifyCustomerService.interpretUserErrors", () => {
  test("no errors means the customer was created", () => {
    expect(ShopifyCustomerService.interpretUserErrors([])).toBe(SubscribeOutcome.Created);
  });

  test("a taken email means they already signed up", () => {
    const outcome = ShopifyCustomerService.interpretUserErrors([
      { field: ["email"], message: "Email has already been taken" },
    ]);

    expect(outcome).toBe(SubscribeOutcome.AlreadySubscribed);
  });

  test("matches the taken-email message regardless of casing", () => {
    const outcome = ShopifyCustomerService.interpretUserErrors([
      { field: ["email"], message: "EMAIL HAS ALREADY BEEN TAKEN" },
    ]);

    expect(outcome).toBe(SubscribeOutcome.AlreadySubscribed);
  });

  test("any other error is a failure", () => {
    const outcome = ShopifyCustomerService.interpretUserErrors([
      { field: ["email"], message: "Email is invalid" },
    ]);

    expect(outcome).toBe(SubscribeOutcome.Failed);
  });

  test("a taken email alongside a real error is still a failure", () => {
    const outcome = ShopifyCustomerService.interpretUserErrors([
      { field: ["email"], message: "Email has already been taken" },
      { field: ["metafields"], message: "Metafield definition not found" },
    ]);

    expect(outcome).toBe(SubscribeOutcome.Failed);
  });
});

describe("ShopifyCustomerService.buildCustomerInput extra tags", () => {
  const base = {
    firstName: "Fanny",
    lastName: "Lie",
    email: "fanny@example.com",
    instagramHandle: null,
    consentedAt: CONSENTED_AT,
  };

  test("appends the sampling and referral tags after the two base tags", () => {
    const input = ShopifyCustomerService.buildCustomerInput({
      ...base,
      extraTags: ["sampling-b01", "ref-fanny"],
    });

    expect(input.tags).toEqual(["prelaunch", "coming-soon", "sampling-b01", "ref-fanny"]);
  });

  test("never repeats a tag", () => {
    const input = ShopifyCustomerService.buildCustomerInput({ ...base, extraTags: ["prelaunch"] });

    expect(input.tags).toEqual(["prelaunch", "coming-soon"]);
  });

  test("keeps the two base tags when no extras are given", () => {
    expect(ShopifyCustomerService.buildCustomerInput(base).tags).toEqual(["prelaunch", "coming-soon"]);
  });
});

describe("reading the pre-launch list", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  /** Answers the token exchange, then each page in turn. */
  function stubShopify(...answers: Array<{ status?: number; body: unknown }>) {
    for (const key of ["SHOPIFY_STORE_DOMAIN", "SHOPIFY_CLIENT_ID", "SHOPIFY_CLIENT_SECRET"]) vi.stubEnv(key, "x");
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("access_token")) return Response.json({ access_token: "t" });
      const next = answers.shift();
      return Response.json(next?.body ?? {}, { status: next?.status ?? 200 });
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  }
  const node = (id: string, marketingState = "SUBSCRIBED", tags = ["prelaunch"]) => ({ id, firstName: "Fanny", tags, defaultEmailAddress: { emailAddress: `${id}@example.com`, marketingState } });
  const page = (nodes: unknown[], endCursor: string | null) => ({ body: { data: { customers: { pageInfo: { hasNextPage: endCursor !== null, endCursor }, nodes } } } });

  test("follows every page and keeps only the tag", async () => {
    stubShopify(page([node("a"), node("b", "UNSUBSCRIBED")], "next"), page([node("c"), node("d", "SUBSCRIBED", ["other"])], null));
    const list = await ShopifyCustomerService.listPrelaunchCustomers();

    expect(list.ok && list.customers.map((customer) => [customer.email, customer.isSubscribed])).toEqual([["a@example.com", true], ["b@example.com", false], ["c@example.com", true]]);
  });

  test("a failing second page fails the whole read", async () => {
    stubShopify(page([node("a")], "next"), { status: 502, body: {} });

    expect(await ShopifyCustomerService.listPrelaunchCustomers()).toEqual({ ok: false, reason: "unavailable", code: "HTTP 502" });
  });

  test("blanked names or emails count as no access, never as a shorter list", async () => {
    stubShopify({ body: { ...page([{ ...node("a"), defaultEmailAddress: null }], null).body, errors: [{ message: "This app is not approved to use the email field." }] } });

    expect(await ShopifyCustomerService.listPrelaunchCustomers()).toMatchObject({ ok: false, reason: "access" });
  });

  test("says when this deployment has no keys", async () => {
    vi.stubEnv("SHOPIFY_CLIENT_SECRET", "");

    expect(await ShopifyCustomerService.listPrelaunchCustomers()).toEqual({ ok: false, reason: "setup", code: null });
  });

  test.each([
    [[{ extensions: { code: "ACCESS_DENIED" } }], "access"],
    [[{ extensions: { code: "THROTTLED" } }], "unavailable"],
    [[{ extensions: { code: "undefinedField" } }], "refused"],
  ])("%o reads as %s", (errors, reason) => {
    expect(classifyListErrors(errors).reason).toBe(reason);
  });
});
