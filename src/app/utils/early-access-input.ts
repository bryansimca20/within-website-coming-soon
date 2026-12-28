import { parseJakartaInputValue } from "./waitlist-window";

/** Raw, untrusted values from the early access form. */
export interface IEarlyAccessInput {
  shopUrl: string;
  shopPassword: string;
  /** What a datetime-local input sends: "2027-02-05T10:00", read as Jakarta time. Empty clears it. */
  opensAt: string;
  includeSamplers: boolean;
}

/** Validated settings. Password and opening may still be empty: sending checks for them, saving does not. */
export interface IEarlyAccessSettings {
  shopUrl: string;
  shopPassword: string | null;
  opensAt: Date | null;
  includeSamplers: boolean;
}

export type ParsedEarlyAccess = { ok: true; settings: IEarlyAccessSettings } | { ok: false; message: string };

/** The shop as it stands before launch; a founder can change it in admin. */
export const DEFAULT_SHOP_URL = "https://shop.getwithin.id";

/** Shopify's own limit on a store password. */
const MAX_PASSWORD_LENGTH = 100;

/** The shop's https address without a trailing slash, or null. A bare "shop.getwithin.id" gets its https. */
export function normalizeShopUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (url.protocol !== "https:" || !url.hostname.includes(".") || url.username !== "" || url.password !== "") return null;

    return url.href.replace(/\/$/, "");
  } catch {
    return null;
  }
}

/** Validates the whole form. */
export function parseEarlyAccessInput(input: IEarlyAccessInput): ParsedEarlyAccess {
  const shopUrl = normalizeShopUrl(input.shopUrl);
  if (shopUrl === null) return { ok: false, message: "Add the shop's address, such as shop.getwithin.id." };

  const shopPassword = input.shopPassword.trim();
  if (shopPassword.length > MAX_PASSWORD_LENGTH) return { ok: false, message: "That password is too long for Shopify." };

  const opensAt = input.opensAt === "" ? null : parseJakartaInputValue(input.opensAt);
  if (input.opensAt !== "" && opensAt === null) return { ok: false, message: "Pick a real opening date and time." };

  return { ok: true, settings: { shopUrl, shopPassword: shopPassword === "" ? null : shopPassword, opensAt, includeSamplers: input.includeSamplers } };
}
