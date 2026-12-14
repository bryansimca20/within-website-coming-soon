import { WaitlistPage } from "@/components/waitlist/WaitlistPage";
import { db } from "@/db/client";
import { INSTAGRAM_URL, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import { SampleRequestService } from "@/services/sample-request.service";

/** Re-checks the sample batch at most once a minute. Admin batch changes refresh `/` at once. */
export const revalidate = 60;

/** Organization + WebSite structured data for search engines. */
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: SITE_NAME,
      url: SITE_URL,
      description: SITE_DESCRIPTION,
      logo: `${SITE_URL}/brand/within-logotype.png`,
      sameAs: [INSTAGRAM_URL],
      areaServed: "ID",
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: SITE_NAME,
      description: SITE_DESCRIPTION,
      inLanguage: "en",
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
  ],
};

/** True while a sample batch takes requests. A database failure hides the samples button rather than breaking `/`. */
async function isSampleBatchOpen(): Promise<boolean> {
  try {
    return (await SampleRequestService.pageState(db, new Date())).kind === "open";
  } catch (error) {
    console.error("Homepage sample batch check failed", error);
    return false;
  }
}

/** WITHIN coming-soon page: the one-screen waitlist. */
export default async function Home() {
  const isBatchOpen = await isSampleBatchOpen();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <WaitlistPage isSampleBatchOpen={isBatchOpen} />
    </>
  );
}
