# Early access email

One email that tells the waitlist how to get into the shop, sent from `/admin/early-access`. The shop is Shopify's own password page: members get the shop's address and the store password.

## The page

1. **Details:** shop address and shop password. Stored in `early_access_email`, one row. The password is never in the code. The day early access opens is shown but not set here. It is a date of its own, `waitlist_settings.opens_at`, separate from the waitlist's closing (founder decision, 2026-12-28), and is set at `/admin/waitlist` ([waitlist.md](waitlist.md)).
2. **Test:** sends the saved version to one typed address, with `[Test]` in the subject and a link to `/unsubscribe/test`, which changes nothing. The waitlist can't be emailed until this version has been tested; changing the address or password clears the test, and so does moving the opening date (`tested_opens_at` holds the date the test named). So does the opening time passing, because the wording changes from "opens today" to "is open".
3. **Send:** held until the opening day, from 00:00 Jakarta time. It is never automatic: a founder presses it that day. The button names how many people will get it, and the count has to be typed to confirm. The server reads Shopify again and refuses if the count, the email or the opening date changed. Moving the date does not reach people who already got the email.

The words are in `early-access-email-copy.ts`. The layout is the sampler emails' (`email-note.ts`).

Shopify's password has no clock: it works the moment someone has it. Send at the opening time, or set that password in Shopify only then. The confirmation says so while the opening is still ahead.

## Who gets it

Shopify customers tagged `prelaunch` whose email marketing state is `SUBSCRIBED`. Shopify is the source of truth for the waitlist, and samplers are on it (founder decision, 2026-12-28): their customers carry the tag too, plus `sampling-*`, and they are subscribed when they ticked "Email me when WITHIN launches." The `sampling-*` tag only changes the email's footer, which says why they get it. Anyone not subscribed is left out and counted on the page.

## Sending

- The browser calls `sendEarlyAccessStepAction` until nobody is left. A step takes 25 people, five a second, half of Resend's default limit.
- `early_access_recipients.email` is unique, and people are claimed with `for update skip locked`, so neither a second press nor a second tab repeats anyone.
- Each send carries a Resend idempotency key made of the row id and `attempt`. A send with no clear answer (timeout, 5xx) is repeated under the same key, which Resend honours for 24 hours. After 23 hours it is listed as unconfirmed and never repeated.
- A quota, rate or configuration refusal stops the send and says why. Pressing send again goes on with the rest. Resend's free plan allows 100 emails a day, shared with the sampler emails.
- An address Resend rejects is set aside and listed.
- Only production sends to the list (`isLiveSite()`). Previews and staging have their own database, so they would not know who already got it.

## Unsubscribe

- Every email links to `/unsubscribe/[token]`, a page with one button. Opening the link does nothing by itself, because mail scanners open links.
- `List-Unsubscribe` and `List-Unsubscribe-Post` give mail apps their own button, which posts to `/api/unsubscribe/[token]`.
- It is written to our row first, then to Shopify. If Shopify is down, the daily cron retries.
