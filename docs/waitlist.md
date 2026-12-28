# Waitlist (`/`)

One-screen page, statically prerendered, from the waitlist design handoff (comp 2c, "feature orbit", on both phone and desktop). Tokens and type are in [DESIGN.md](../DESIGN.md). It reads two things from the database, whether a sample batch is open and the waitlist's two dates, and writes in one place: Shopify customers.

The page revalidates at most every 60 seconds (`revalidate = 60` in `app/page.tsx`), so a batch that fills up or reopens shows within a minute. The admin actions that change a batch's status, capacity or existence, or either waitlist date, call `revalidatePath("/")`, so the founder's changes show at once. If the database check fails, the samples button is hidden and the rest of the page renders.

## Page

- One viewport with no scroll (`h-dvh overflow-hidden`). Phone and desktop comps switch at `desk:` (900px).
- The floating sachet is a CSS keyframe (`animate-sachet-float`), off under reduced motion. It is the design's one sanctioned loop.
- The opening plays once, in CSS only so it starts at first paint rather than after hydration: the dotted ring fills clockwise from the bottom-right tile (an SVG mask whose `stroke-dashoffset` transitions from `@starting-style`), each tile lands as the fill passes it, and the headline, subline and button rise 8px over 300ms in a 50ms stagger (`tw-animate-css` `animate-in`). The sachet only rises, never fades: it is the phone's LCP element, and an opacity fade delays LCP. All of it is off under reduced motion.
- Hover speaks one language, the ink stamp the joined button uses: a tile floods ink from the left, and the orange button draws an ink rule along its bottom edge. The ink "Claim your samples" link under it nudges its arrow right. The button's hidden layers carry `visibility` timed to their fades, so its accessible name always matches the words on screen.
- Under the orange button, an ink "Claim your samples" link goes to `/sample`, shown only while a batch takes requests (`pageState` is `open`) and the waitlist has no closing date. It never shows next to the countdown (founder decision, 2026-12-28), and stays off after the date passes; `/sample` stays reachable by its own address. It is ink so the orange stays the waitlist's alone (DESIGN.md: one accent per view).
- A skip link ("Skip to the waitlist button") is the first tab stop and lands on the button (`#join`). The header sits outside `<main>`.
- Icons are the hand-drawn SVGs in `components/waitlist/svg/`.
- Every string, layout and feature lives in `components/waitlist/utils/waitlist-copy.ts`.
- Interactions go through `trackWaitlistEvent()` in `waitlist-analytics.ts`.
- [dialog.tsx](../src/components/ui/dialog.tsx) carries behaviour only (focus trap, Escape, focus return, fade); each caller positions the popup and sets its surface. The phone bottom sheet is this same Dialog pinned to the bottom edge.

## Early access: the closing date and the opening date

Everyone on the waitlist can order before WITHIN opens to everyone. While the waitlist has a closing date, the page says so under the subline, in the form, and in the confirmation.

There are two dates (founder decisions, 2026-12-28). First the waitlist closes, starting at 15 January 2027, 23:59 WIB (set by migration `0016_early_access_opens`). Then early access opens, probably a couple of days later; that date waits on the manufacturer. On that day people on the list get the shop link and password by email. Founders set both at `/admin/waitlist`, in Jakarta time.

They are `waitlist_settings.closes_at` and `waitlist_settings.opens_at`, one row, read and written by `WaitlistSettingsService` (`dates`, `opensAt`, `setClosesAt`, `setOpensAt`). Nobody joins once early access is up, so the service and a check constraint refuse an opening before the closing, or without one. While the opening has no date, the admin card says it is missing, in red from 7 days before the closing, and no page names an opening. Setting the opening unlocks nothing: the shop's password and the email are separate steps.

| Closing date | What visitors get |
| --- | --- |
| Removed | The waitlist stays open. The page, form and confirmation look and read as they did before early access (founder decision, 2026-12-28): no countdown, no mention of early access, and "Claim your samples" back while a batch takes requests |
| In the future | "Join by 15 January, 23:59 WIB for early access." and `WaitlistCountdown`, ticking once a second. The form names the closing too. Once the opening has a date, both lines add it |
| Passed | `WaitlistClosedNotice` and an Instagram link replace the offer and the orange button. It says everyone on the list gets an email when early access opens, with the date once there is one, and "gets early access" after it. `/sample` swaps its waitlist button for the same link. `subscribeAction` refuses with "The waitlist closed on ..." |

- `/` is cached, so the countdown is empty in the HTML and `useWaitlistClosed` compares the date with the visitor's clock: an open tab closes within a second of the date. `subscribeAction` checks the server's clock, which decides.
- Phones under 720px tall show the countdown without the sentence above it; under 600px the product line goes too.
- The page never scrolls, so laptop windows under 680px tall tighten their spacing while the countdown shows.
- If the date cannot be read, the page and the action both count as "no dates": a late signup costs less than a lost one.
- Admin refuses a date that has passed. Removing the closing date, or setting a later one, opens a closed waitlist again.
- The closing date does not stop samples: `requestSampleAction` and `seedSampleAction` still add the sampler to Shopify with the `prelaunch` tag after it, plus a `sampling-*` tag. Samplers are on the waitlist, so a subscribed one gets the early access email too ([early-access-email.md](early-access-email.md)).

## Signup path

`WaitlistForm` mounts inside `WaitlistSheet` (a bottom sheet on phones, a centred modal on desktop), opened by the one orange button. On `/sample`, `SampleWaitlistButton` opens the same sheet and confirmation in place (coming soon and batch full), so visitors join without leaving the page.

```
WaitlistForm ("use client", mounted inside WaitlistSheet)
  ├─ validateField() per field               → each error shown under its own field
  └─ subscribeAction(formData) ("use server", called inside useTransition)
       ├─ checkBotId()                       → isBot ? generic error
       ├─ isHoneypotTripped()                → tripped ? report success, write nothing
       ├─ parseSubscriberInput()             → same validator, re-run server-side
       ├─ WaitlistSettingsService            → past the closing date ? "The waitlist closed on ..."
       └─ ShopifyCustomerService.createPrelaunchSubscriber()
            └─ Admin GraphQL customerCreate  → customer tagged `prelaunch`, SUBSCRIBED
```

- Fields run email, name, Instagram, all required. `SUBSCRIBER_FIELD_ORDER` and `validateField` in `subscriber-input.ts` drive both the form and the server check. Each field is checked on blur and on submit.
- The form calls the action directly rather than through `useActionState`, because the sheet keeps the typed values for "Edit my details".
- On success the sheet closes and `WaitlistJoinedDialog` opens: a centred popup at every size that thanks the visitor by first name, signed WITHIN / Jakarta, with the Instagram follow as the next step. The orange button stamps to ink with a check (`data-joined`) and reopens that popup from then on.
- "Edit my details" re-opens the form. A second submit with the same email is a duplicate, which reports success and changes nothing in Shopify.
- `/` must stay listed in `initBotId({ protect })`.
