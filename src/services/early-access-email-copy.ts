/**
 * Every line of the early access email. Same voice as the sampler emails: short, warm, plain, no hype.
 * `{name}` is the member's first name, `{shop}` the shop's address without https, `{opens}` the opening in Jakarta time (WIB).
 */
export const EARLY_ACCESS_EMAIL_COPY = {
  label: "EARLY ACCESS",
  place: "JAKARTA",
  footer: "You're getting this because you joined the WITHIN waitlist at getwithin.id. Reply to this email with any question and a person will answer.",
  // Used instead when samplers are included: they agreed to launch emails with their request, not on the waitlist form.
  samplerFooter: "You're getting this because you requested a WITHIN sample at getwithin.id. Reply to this email with any question and a person will answer.",
  unsubscribe: "Unsubscribe",
  // While the shop is open to the waitlist.
  open: {
    subject: "{name}, your early access is open",
    subjectPlain: "Your early access to WITHIN is open",
    preheader: "The shop is open for the waitlist. Here is your password and how to order.",
    intro: "You signed up before there was anything to buy, so the shop opens to you first. It's open now, before everyone else.",
  },
  // Between midnight and the opening time. It never goes out before the opening day, so "today" always holds.
  upcoming: {
    subject: "{name}, your early access opens today",
    subjectPlain: "Your early access to WITHIN opens today",
    preheader: "The shop opens for the waitlist on {opens}. Here is how to get in.",
    intro: "You signed up before there was anything to buy, so the shop opens to you first, before everyone else.",
  },
  headline: "You're first, {name}.",
  headlinePlain: "You're first.",
  opensLabel: "OPENS",
  passwordLabel: "YOUR PASSWORD",
  stepsLabel: "HOW TO GET IN",
  steps: [
    { title: "Open the shop.", body: "Tap the button below, or go to {shop}." },
    { title: "Enter your password.", body: "The shop asks for it on the first page. Type it exactly as shown above." },
    { title: "Place your order.", body: "Add WITHIN to your cart, then check out with your delivery address." },
  ],
  closing: [
    "The first 50 orders from the waitlist come with a free 550 ml WITHIN bottle.",
    "The password is only for the waitlist, so please keep it to yourself.",
  ],
  button: "Open the shop",
  /** Stand-ins for what a founder has not set yet, in the preview and in test sends only. */
  missing: { opens: "Date not set yet", password: "Not set yet" },
} as const;
