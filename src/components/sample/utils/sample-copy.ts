import { CONFIRM_WITHIN_HOURS } from "@/app/utils/bank-transfer";
import { SHIP_WITHIN_WORKING_DAYS } from "@/app/utils/sample-state";
import { INSTAGRAM_HANDLE } from "@/lib/site";
import type {
  FeedbackFelt,
  HeardFrom,
  Hope,
  SessionLength,
  SessionsPerWeek,
  TrainingType,
  WhyReason,
  WouldReachAgain,
} from "@/app/utils/sample-options";

/** "Rp 10.000": dot thousands, no decimals. */
export function formatRupiah(amount: number): string {
  return `Rp ${Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
}

export function formatPayButton(amount: number): string {
  return `Pay shipping ${formatRupiah(amount)}`;
}

/** Chip options for one closed answer set, in the set's order. */
export function choiceOptions<T extends string>(keys: readonly T[], labels: Record<T, string>) {
  return keys.map((value) => ({ value, label: labels[value] }));
}

/** Every visitor-facing line that names the batch or its size, built from the batch /sample is serving. */
export function batchCopy(batch: { label: string; capacity: number }) {
  return {
    label: `SAMPLE ${batch.label.toUpperCase()}`,
    introHeadline: `Be one of the first ${batch.capacity} to train with it.`,
    closedHeadline: `${batch.label} is claimed.`,
    pageTitle: `Sample ${batch.label}`,
  };
}

/** Answer labels per option set, keyed by the stored option key. */
export const OPTION_LABEL: {
  trainingType: Record<TrainingType, string>;
  sessionsPerWeek: Record<SessionsPerWeek, string>;
  sessionLength: Record<SessionLength, string>;
  heardFrom: Record<HeardFrom, string>;
  whyReason: Record<WhyReason, string>;
  hope: Record<Hope, string>;
  felt: Record<FeedbackFelt, string>;
  wouldReachAgain: Record<WouldReachAgain, string>;
} = {
  trainingType: {
    running: "Running",
    hyrox: "Hyrox / hybrid",
    gym: "Gym / strength",
    cycling: "Cycling",
    padel: "Padel",
    other: "Other",
  },
  sessionsPerWeek: { one_to_two: "1 to 2", three_to_four: "3 to 4", five_plus: "5+" },
  sessionLength: { under_45: "Under 45 min", from_45_to_90: "45 to 90 min", over_90: "90+ min" },
  heardFrom: {
    friend: "A friend or someone I train with",
    founding_member: "A WITHIN founding member",
    instagram: "Instagram",
    community: "My club, crew or community",
    other: "Other",
  },
  whyReason: {
    sweat_heat: "I sweat a lot in the heat",
    cramps_fade: "I get cramps or fade on long sessions",
    current_drink: "My current drink doesn't work well enough",
    no_sugar: "I want something without sugar",
    recommended: "Someone I trust recommended it",
    local_brand: "I like trying new local brands",
    other: "Other",
  },
  hope: {
    more_energy: "More energy",
    less_cramping: "Fewer cramps",
    faster_recovery: "Faster recovery",
    felt_hydrated: "Feel properly hydrated",
    other: "Other",
  },
  felt: {
    more_energy: "More energy",
    less_cramping: "Less cramping",
    faster_recovery: "Faster recovery",
    felt_hydrated: "Felt properly hydrated",
    no_difference: "No difference",
    other: "Other",
  },
  wouldReachAgain: {
    yes_definitely: "Yes, definitely",
    probably: "Probably",
    not_sure: "Not sure",
    not_for_me: "Not for me",
  },
};

/** Every visitor-facing string on the sample pages. Validation errors live with the validators. */
export const SAMPLE_COPY = {
  intro: {
    why: "We're not on sale yet, but we wanted you to try it first. Your feedback matters to us.",
    offerBefore: "You'll get ",
    offerBold: "3 sachets",
    offerAfter: " as your samples. Just cover the shipping.",
    cta: "Claim my samples",
    note: "Takes about 2 minutes. You see the shipping cost before you pay.",
  },
  steps: ["About you", "Your training", "Your sessions", "You and WITHIN", "Shipping"] as const,
  stepCounter: (step: number) => `Step ${step} of 5`,
  seed: {
    title: "Register your samples",
    intro: "A few questions about how you train, so we can read your check-in properly. Takes about two minutes.",
    steps: ["About you", "Your training", "Your sessions", "You and WITHIN", "Phone"] as const,
    phoneHeading: "How can we reach you?",
    emailHint: "We'll send your check-in link here.",
    phoneHint: "We'll only message you about your samples.",
    submit: "Register",
    submitting: "Registering",
    signedOut: "This phone is signed out of WITHIN admin. Hand it back to the WITHIN team.",
    thanksTitle: (name: string) => `Thanks, ${name}.`,
    thanksBody: "Your samples are registered. We'll email you a check-in link. Try WITHIN over a few sessions, then tell us how it went.",
    seedAnother: "Register another",
    already: "This email already has WITHIN samples registered.",
  },
  headings: {
    contact: "Who are the samples for?",
    training: "How do you train?",
    sessions: "How much do you train?",
    within: "What brings you to WITHIN?",
    shipping: "Where should we send it?",
  },
  continue: "Continue",
  checking: "Checking",
  back: "Back",
  opening: "Opening payment",
  payShipping: "Pay shipping",
  /** Under the pay button in a Xendit batch, since the next page is Xendit's, not ours. */
  xenditNote:
    "Opens Xendit's payment page with a QRIS code. Scan it with any banking or e-wallet app. On this phone? Screenshot the code, then upload it from your gallery in your app's QRIS scanner.",
  /** The way out of every dead end: a person to message. The handle is linked by SampleContactLine. */
  contact: { before: "Need help? Message us on Instagram at ", after: "." },
  /** The line under every chip question, so one-answer and many-answer questions read differently at a glance. */
  choiceHint: { one: "Pick one", all: "Pick all that apply" },
  training: {
    trainingPrimary: "Which do you do most?",
    runClub: "Club, crew or community (optional)",
    runClubPlaceholder: "Club or crew name",
    sessionsPerWeek: "How many times a week do you train, all together?",
    sessionLength: "How long is a typical session?",
    heardFrom: "How did you hear about us?",
    whyReasons: "Why do you want to try it?",
    hopes: "What do you hope it does for you?",
    other: "Tell us more",
  },
  delivery: {
    fullName: "Name",
    fullNamePlaceholder: "Your full name",
    email: "Email",
    emailPlaceholder: "you@email.com",
    emailHint: "We'll send your confirmation and tracking link here.",
    emailTaken: `This email already has WITHIN samples. Your status link is in your inbox. Can't find it? Message us on Instagram at ${INSTAGRAM_HANDLE}.`,
    whatsapp: "Phone",
    whatsappPlaceholder: "0812 3456 7890",
    whatsappHint: "For the courier only.",
    // In a bank-transfer batch a founder may message them about the payment, so "only" would not be true.
    whatsappHintBankTransfer: "For the courier, and for us if we need to check your transfer.",
    instagram: "Instagram",
    instagramPlaceholder: "handle",
    area: "Area",
    postalCode: "Postal code",
    areaPlaceholder: "e.g. 12110",
    areaSearching: "Searching",
    areaEmpty: "No area found for this postal code. Check the five digits.",
    areaFailed: "Could not search areas right now.",
    areaChange: "Change",
    addressLine: "Street address",
    addressPlaceholder: "Street, number, building, floor",
    deliveryNote: "Note for the courier (optional)",
    deliveryNotePlaceholder: "Gate code, landmark",
    willShare: "I promise to share my feedback after trying it.",
    willShareNote: "Your samples come with a QR code that opens a short feedback form. It takes under a minute.",
    consent: "Email me when WITHIN launches.",
    /** Above the pay button: who gets the sampler's details, and how to have them deleted (wording approved 2026-12-10). */
    privacy:
      "Your name, phone and address go to the courier through Biteship. The payment provider gets only what it needs to take the payment. Your name, email and Instagram go to our customer list on Shopify, and our emails reach you through Resend. Your answers stay with WITHIN. To have your data deleted, message us on Instagram.",
  },
  shipping: {
    pickArea: "Pick your area to see courier prices.",
    loading: "Getting courier prices",
    noCourier: "No courier serves this area right now.",
    failed: "Could not load courier prices.",
    changed: "Courier prices have changed. Pick a courier again.",
    retry: "Try again",
    shipsWithin: `We ship within ${SHIP_WITHIN_WORKING_DAYS} working days of payment. The courier time counts from then.`,
  },
  upcoming: {
    headline: "Samples are coming soon.",
    why: "Before WITHIN goes on sale, people who train in the heat get to try it first.",
    when: "Requests aren't open yet. Join the waitlist and you'll hear as soon as they are.",
    whenWaitlistClosed: "Requests aren't open yet. Follow us on Instagram to hear when they are.",
    cta: "Join the waitlist",
    notePrefix: "Or follow ",
  },
  closed: {
    headlineNoBatch: "Samples aren't available right now.",
    body: "Every sample in this batch is spoken for. Join the waitlist and hear first when the next batch opens.",
    bodyWaitlistClosed: "Every sample in this batch is spoken for. Follow us on Instagram to hear when the next batch opens.",
    cta: "Join the waitlist",
  },
  already: {
    headline: "You've already claimed your samples.",
    body: (email: string) => `We sent your status link to ${email} again.`,
  },
  status: {
    youreIn: (name: string) => `You're in, ${name}.`,
    almost: (name: string) => `Almost there, ${name}.`,
    lapsedHeadline: (name: string) => `Your hold has lapsed, ${name}.`,
    cancelledHeadline: "This request was cancelled.",
    boxOf: (box: string, batch: string) => `${box} of ${batch}`,
    steps: { requested: "Requested", paid: "Paid", confirmed: "Payment confirmed", shipped: "Shipped", delivered: "Delivered" },
    payLabel: "Shipping to pay",
    holdLeft: (text: string) => `Your samples are held for ${text}.`,
    payNow: "Pay now",
    payFallback: "Open the payment page",
    lapsedBody: "The payment window closed and your samples went back to the batch.",
    lapsedCta: "Request again",
    feedbackLabel: "ONE THING WE ASK",
    feedbackBody: "After a few sessions, tell us how it went. It takes under a minute.",
    feedbackCta: "Tell us how it went",
    feedbackDone: "Thanks, we have your feedback.",
    deliveryHeading: "DELIVERY",
    track: "Track the parcel",
    /** A failed, returned or refused delivery: the courier's words stay in the timeline, this says what happens next. */
    deliveryProblem: "There is a problem with your delivery. We are checking it with the courier and will contact you.",
    waybill: (id: string) => `Waybill ${id}`,
  },
  // The status page of a bank-transfer request: pay, then send the proof on WhatsApp.
  transfer: {
    steps: ["Pay", "Send proof"] as const,
    stepCounter: (step: number) => `${step} of 2`,
    transferTo: "TRANSFER TO",
    bank: "Bank",
    holder: "Account holder",
    number: "Account number",
    codeLabel: "BERITA TRANSFER",
    codeNote: "Put this code in Berita Transfer so we can match your payment.",
    screenshotNote: "Have your transfer screenshot ready.",
    reported: "I've transferred",
    reporting: "Saving",
    proofHeadline: "One last step.",
    proofBody: "We process your request once your transfer proof reaches us on WhatsApp. Send the screenshot and we'll take it from there.",
    proofCta: "Send proof on WhatsApp",
    yourCode: "YOUR CODE",
    promise: `We confirm transfers within ${CONFIRM_WITHIN_HOURS} hours.`,
    lapsedProof: "Already transferred? Send us the proof on WhatsApp.",
    cancelledProof: "Did you transfer? Message us on WhatsApp and we'll look into it.",
    copy: "Copy",
    copied: "Copied",
    copiedAnnouncement: (what: string) => `${what} copied`,
    amountWhat: "Amount",
    numberWhat: "Account number",
    codeWhat: "Code",
    proofMessage: (code: string, amount: string, name: string) => `Hi WITHIN, here is my transfer proof for sample order ${code} (${amount}, ${name}).`,
  },
  feedback: {
    emailHeadline: "Thanks for trying WITHIN.",
    emailIntro: "First, let's verify it's you with the email you claimed your samples with. Then a quick review, under a minute.",
    emailLabel: "Email",
    emailButton: "Start your review",
    emailPlaceholder: "you@email.com",
    emailNotFound: "We couldn't find samples claimed with this email. Use the email you claimed them with.",
    emailNotShipped: "Your samples haven't shipped yet. Come back once you've tried them.",
    emailAlreadyGiven: "We already have your review. Thank you.",
    checking: "Checking",
    steps: ["Your review", "Headline", "Taste and effect", "How you felt"] as const,
    stepCounter: (step: number) => `${step} of 4`,
    ratingQuestion: "How was it?",
    ratingQuestionNamed: (name: string) => `How was it, ${name}?`,
    ratingLegend: "Your rating",
    ratingWords: ["Tap a star", "Poor", "Fair", "Good", "Very good", "Excellent"] as const,
    starLabel: (stars: number) => (stars === 1 ? "1 star" : `${stars} stars`),
    reviewLabel: "Tell us about it",
    reviewPlaceholder: "How it tasted, when you took it, how it went",
    shareQuestion: "Can we share your review?",
    shareYes: "Yes, show it with my first name",
    shareNo: "No, keep it private",
    shareNote: "Shared reviews may appear on our website and Instagram, noted as from a free sample.",
    headlineQuestion: "Sum it up in a few words",
    yourReview: "Your review",
    headlineLabel: "Headline (optional)",
    headlinePlaceholder: "e.g. My new long-run drink",
    skip: "Skip",
    scoresHeading: "Two quick ratings",
    tasteQuestion: "How did it taste?",
    tasteLow: "Not for me",
    tasteHigh: "Loved it",
    effectivenessQuestion: "How effective was it for you?",
    effectivenessLow: "Not effective",
    effectivenessHigh: "Very effective",
    feltQuestion: "How did you feel after drinking it?",
    feltOther: "Tell us more",
    finish: "Finish",
    saving: "Saving",
    thanksHeadline: "Thank you.",
    thanksHeadlineNamed: (name: string) => `Thank you, ${name}.`,
    thanksBody: [
      "You were one of the first people to train with WITHIN, and you took the time to tell us how it really went.",
      "We're a small team in Jakarta, and we read every review ourselves. Yours helps us make WITHIN better, before anyone else gets to try it.",
      "Thank you for being part of the very start of this.",
    ],
  },
} as const;
