/** The live domain. The apex redirects here, so links skip the hop. */
const PRODUCTION_URL = "https://www.getwithin.id";

/** This deployment's own origin: an explicit override, else the Vercel preview host, localhost in dev, else production. */
export function resolveSiteUrl(): string {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  if (process.env.VERCEL_ENV === "preview") {
    const host = process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL;
    if (host) return `https://${host}`;
  }
  if (process.env.NODE_ENV === "development") return "http://localhost:3000";
  return PRODUCTION_URL;
}

/** The production deployment. Previews and local runs share the Shopify store but not the database, so nothing bulk goes out from them. */
export function isLiveSite(): boolean {
  return process.env.VERCEL_ENV === "production";
}

/** Base for every absolute URL the site emits (metadata, emails, the Snap finish callback). */
export const SITE_URL = resolveSiteUrl();

/** Brand name used across metadata and structured data. */
export const SITE_NAME = "WITHIN";

/** Default meta description — honest, keyword-bearing, on-brand. */
export const SITE_DESCRIPTION =
  "Take back what you lose in the heat. 1,000 mg sodium, 250 mg potassium, 50 mg magnesium, 0.3 g sugar per sachet. Join the WITHIN waitlist.";

/** Instagram — the only live channel before launch. */
export const INSTAGRAM_HANDLE = "@withinrecovery";
export const INSTAGRAM_URL = "https://instagram.com/withinrecovery";
