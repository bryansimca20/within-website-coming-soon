import "server-only";

import { requireEnv } from "@/lib/env";

/** Result of attempting to add one address to the pre-launch list. */
export enum SubscribeOutcome {
  Created = "created",
  AlreadySubscribed = "already-subscribed",
  Failed = "failed",
}

/** A single `userErrors` entry returned by an Admin API mutation. */
export interface IShopifyUserError {
  field: string[] | null;
  message: string;
}

/** Validated values for one pre-launch signup, plus the moment consent was given. */
export interface IPrelaunchSubscriber {
  firstName: string;
  lastName: string | null;
  email: string;
  instagramHandle: string | null;
  /** When they agreed to marketing email; null saves the customer without subscribing them. */
  consentedAt: string | null;
  /** Tags beyond the two every pre-launch signup carries, such as `sampling-b01` or `ref-fanny`. */
  extraTags?: string[];
}

/** Shape of the `CustomerInput` we send to `customerCreate`. */
interface ICustomerInput {
  email: string;
  firstName: string;
  lastName?: string;
  tags: string[];
  emailMarketingConsent?: {
    marketingState: "SUBSCRIBED";
    marketingOptInLevel: "SINGLE_OPT_IN";
    consentUpdatedAt: string;
  };
  metafields?: Array<{
    namespace: string;
    key: string;
    type: string;
    value: string;
  }>;
}

/** Shape of a successful `client_credentials` token exchange. */
interface ITokenResponse {
  access_token: string;
  scope: string;
  expires_in: number;
}

const ADMIN_API_VERSION = "2026-07";

/** Segments the launch campaign. `coming-soon` records where the signup came from. */
const PRELAUNCH_TAG = "prelaunch";
const PRELAUNCH_TAGS = [PRELAUNCH_TAG, "coming-soon"];

/** Prefix of the per-batch tag a sample request adds, e.g. `sampling-b01`. */
export const SAMPLING_TAG_PREFIX = "sampling-";

/** Requires a matching metafield definition in Shopify admin to be visible in the UI. */
const INSTAGRAM_METAFIELD = { namespace: "custom", key: "instagram_handle" };

/** A hung provider must not hang a visitor or a webhook. */
const REQUEST_TIMEOUT_MS = 8_000;

const DUPLICATE_EMAIL_MESSAGE = "email has already been taken";

const CREATE_CUSTOMER_MUTATION = `
  mutation CreatePrelaunchSubscriber($input: CustomerInput!) {
    customerCreate(input: $input) {
      customer { id }
      userErrors { field message }
    }
  }
`;

/** One customer on the pre-launch list, as the early access email needs them. */
export interface IPrelaunchCustomer {
  id: string;
  firstName: string | null;
  /** Null when the customer has no email address. */
  email: string | null;
  tags: string[];
  /** Shopify's own consent state is SUBSCRIBED: they agreed and have not left since. */
  isSubscribed: boolean;
}

/**
 * Why the list could not be read. `setup`: this deployment has no Shopify keys. `credentials`: Shopify rejects them.
 * `access`: the app may not see customers. `refused`: any other error answer. `unavailable`: no answer, which may pass.
 */
export type PrelaunchListFailure = "setup" | "credentials" | "access" | "refused" | "unavailable";

/** The whole pre-launch list, or why it could not be read. `code` is a status or error code for the founder, never Shopify's text. */
export type PrelaunchListResult = { ok: true; customers: IPrelaunchCustomer[] } | { ok: false; reason: PrelaunchListFailure; code: string | null };

interface IGraphqlError {
  message?: string;
  extensions?: { code?: string };
}

/** A GraphQL answer: data and errors can arrive together, since Shopify blanks single fields it won't share. */
type AdminApiResult<TData> =
  | { ok: true; data: TData | null; errors: IGraphqlError[] }
  | { ok: false; reason: "credentials" | "access" | "refused" | "unavailable"; code: string | null };

const SHOPIFY_KEYS = ["SHOPIFY_STORE_DOMAIN", "SHOPIFY_CLIENT_ID", "SHOPIFY_CLIENT_SECRET"];

interface ICustomerPage {
  customers: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    nodes: Array<{
      id: string;
      firstName: string | null;
      tags: string[];
      defaultEmailAddress: { emailAddress: string | null; marketingState: string } | null;
    }>;
  };
}

/** Shopify's largest page. */
const CUSTOMER_PAGE_SIZE = 250;

const LIST_PRELAUNCH_QUERY = `
  query PrelaunchCustomers($first: Int!, $after: String, $query: String!) {
    customers(first: $first, after: $after, query: $query) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id
        firstName
        tags
        defaultEmailAddress { emailAddress marketingState }
      }
    }
  }
`;

const UNSUBSCRIBE_MUTATION = `
  mutation UnsubscribeCustomer($input: CustomerEmailMarketingConsentUpdateInput!) {
    customerEmailMarketingConsentUpdate(input: $input) {
      userErrors { field message }
    }
  }
`;

/** Shopify refusing the data itself, through a missing scope or missing customer data access. */
function isAccessError(error: IGraphqlError): boolean {
  return error.extensions?.code === "ACCESS_DENIED" || /access denied|not approved/i.test(error.message ?? "");
}

/** What a list read's GraphQL errors mean for the founder. */
export function classifyListErrors(errors: IGraphqlError[]): { reason: PrelaunchListFailure; code: string | null } {
  const code = errors.find((error) => error.extensions?.code !== undefined)?.extensions?.code ?? null;
  if (errors.some(isAccessError)) return { reason: "access", code };

  return { reason: code === "THROTTLED" || code === "INTERNAL_SERVER_ERROR" ? "unavailable" : "refused", code };
}

/** Writes pre-launch signups into Shopify as customers; with email marketing consent only when they gave it. */
export class ShopifyCustomerService {
  /** Builds the `customerCreate` input. Consent is set inline so no unsubscribed window exists. */
  static buildCustomerInput(subscriber: IPrelaunchSubscriber): ICustomerInput {
    const input: ICustomerInput = {
      email: subscriber.email,
      firstName: subscriber.firstName,
      tags: [...new Set([...PRELAUNCH_TAGS, ...(subscriber.extraTags ?? [])])],
    };

    if (subscriber.consentedAt !== null) {
      input.emailMarketingConsent = {
        marketingState: "SUBSCRIBED",
        marketingOptInLevel: "SINGLE_OPT_IN",
        consentUpdatedAt: subscriber.consentedAt,
      };
    }

    if (subscriber.lastName !== null) {
      input.lastName = subscriber.lastName;
    }

    if (subscriber.instagramHandle !== null) {
      input.metafields = [
        {
          ...INSTAGRAM_METAFIELD,
          type: "single_line_text_field",
          value: subscriber.instagramHandle,
        },
      ];
    }

    return input;
  }

  /** A duplicate address is a success from the visitor's side; anything else is a real failure. */
  static interpretUserErrors(userErrors: IShopifyUserError[]): SubscribeOutcome {
    if (userErrors.length === 0) {
      return SubscribeOutcome.Created;
    }

    const allDuplicates = userErrors.every((userError) =>
      userError.message.toLowerCase().includes(DUPLICATE_EMAIL_MESSAGE)
    );

    return allDuplicates ? SubscribeOutcome.AlreadySubscribed : SubscribeOutcome.Failed;
  }

  /**
   * Exchanges the app's client credentials for a short-lived Admin API token.
   * Dev Dashboard apps issue no static token, so each write mints a fresh 24h token.
   */
  static async fetchAccessToken(storeDomain: string): Promise<string | null> {
    const clientId = requireEnv("SHOPIFY_CLIENT_ID");
    const clientSecret = requireEnv("SHOPIFY_CLIENT_SECRET");

    const response = await fetch(`https://${storeDomain}/admin/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: clientId,
        client_secret: clientSecret,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      console.error("[shopify] token exchange failed", response.status, await response.text());
      return null;
    }

    const payload: ITokenResponse = await response.json();

    return payload.access_token;
  }

  /** One Admin API call. Logs every failure; `name` labels the log lines. */
  private static async requestAdminApi<TData>(name: string, query: string, variables: Record<string, unknown>): Promise<AdminApiResult<TData>> {
    const storeDomain = requireEnv("SHOPIFY_STORE_DOMAIN");
    const accessToken = await ShopifyCustomerService.fetchAccessToken(storeDomain);

    if (accessToken === null) {
      return { ok: false, reason: "credentials", code: null };
    }

    const response = await fetch(
      `https://${storeDomain}/admin/api/${ADMIN_API_VERSION}/graphql.json`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Shopify-Access-Token": accessToken,
        },
        body: JSON.stringify({ query, variables }),
        cache: "no-store",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      }
    );

    if (!response.ok) {
      console.error(`[shopify] ${name} HTTP failure`, response.status, await response.text());
      const reason = response.status >= 500 || response.status === 429 ? "unavailable" : response.status === 401 || response.status === 403 ? "access" : "refused";
      return { ok: false, reason, code: `HTTP ${response.status}` };
    }

    const payload: { data?: TData | null; errors?: unknown } = await response.json();
    const errors: IGraphqlError[] = Array.isArray(payload.errors) ? payload.errors : [];

    if (errors.length > 0) {
      console.error(`[shopify] ${name} GraphQL errors`, errors);
    }

    return { ok: true, data: payload.data ?? null, errors };
  }

  /**
   * Reads everyone tagged `prelaunch`, page by page. All or nothing: a page that fails fails the read, so a
   * partial list can never pass for the whole one.
   */
  static async listPrelaunchCustomers(): Promise<PrelaunchListResult> {
    if (SHOPIFY_KEYS.some((key) => (process.env[key] ?? "") === "")) return { ok: false, reason: "setup", code: null };

    const customers: IPrelaunchCustomer[] = [];
    let after: string | null = null;

    try {
      do {
        const result: AdminApiResult<ICustomerPage> = await ShopifyCustomerService.requestAdminApi<ICustomerPage>("customers", LIST_PRELAUNCH_QUERY, {
          first: CUSTOMER_PAGE_SIZE,
          after,
          query: `tag:${PRELAUNCH_TAG}`,
        });
        if (!result.ok) return result;
        if (result.errors.length > 0 || result.data === null) return { ok: false, ...classifyListErrors(result.errors) };

        const page: ICustomerPage["customers"] = result.data.customers;
        for (const node of page.nodes) {
          // The search index can match loosely; the tag itself decides.
          if (!node.tags.includes(PRELAUNCH_TAG)) continue;
          customers.push({
            id: node.id,
            firstName: node.firstName,
            email: node.defaultEmailAddress?.emailAddress ?? null,
            tags: node.tags,
            isSubscribed: node.defaultEmailAddress?.marketingState === "SUBSCRIBED",
          });
        }
        if (page.pageInfo.hasNextPage && page.pageInfo.endCursor === null) return { ok: false, reason: "unavailable", code: null };
        after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
      } while (after !== null);
    } catch (error) {
      console.error("[shopify] customers read threw", error);
      return { ok: false, reason: "unavailable", code: null };
    }

    return { ok: true, customers };
  }

  /** Withdraws a customer's email marketing consent. Logs and returns false on failure. */
  static async unsubscribe(customerId: string): Promise<boolean> {
    try {
      const result = await ShopifyCustomerService.requestAdminApi<{ customerEmailMarketingConsentUpdate: { userErrors: IShopifyUserError[] } | null }>(
        "customerEmailMarketingConsentUpdate",
        UNSUBSCRIBE_MUTATION,
        { input: { customerId, emailMarketingConsent: { marketingState: "UNSUBSCRIBED" } } }
      );
      const update = result.ok && result.errors.length === 0 ? (result.data?.customerEmailMarketingConsentUpdate ?? null) : null;
      if (update === null) return false;
      if (update.userErrors.length > 0) {
        console.error("[shopify] unsubscribe userErrors", update.userErrors);
        return false;
      }

      return true;
    } catch (error) {
      console.error("[shopify] unsubscribe threw", error);
      return false;
    }
  }

  /** Creates the customer. Never throws for expected outcomes; logs and reports failure instead. */
  static async createPrelaunchSubscriber(
    subscriber: IPrelaunchSubscriber
  ): Promise<SubscribeOutcome> {
    const result = await ShopifyCustomerService.requestAdminApi<{ customerCreate: { userErrors: IShopifyUserError[] } | null }>(
      "customerCreate",
      CREATE_CUSTOMER_MUTATION,
      { input: ShopifyCustomerService.buildCustomerInput(subscriber) }
    );

    if (!result.ok || result.errors.length > 0) {
      return SubscribeOutcome.Failed;
    }

    const userErrors: IShopifyUserError[] = result.data?.customerCreate?.userErrors ?? [];
    const outcome = ShopifyCustomerService.interpretUserErrors(userErrors);

    if (outcome === SubscribeOutcome.Failed) {
      console.error("[shopify] customerCreate userErrors", userErrors);
    }

    return outcome;
  }
}
