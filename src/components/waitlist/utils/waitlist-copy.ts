import { formatClosingShort, type IWaitlistWindow } from "@/app/utils/waitlist-window";

/** The two tappable features on the dotted circle. */
export enum WaitlistFeatureId {
  Facts = "facts",
  Heat = "heat",
}

/** One feature tile: its two-line label, and the card it opens. */
export interface IWaitlistFeature {
  id: WaitlistFeatureId;
  labelLines: [string, string];
  cardLabel: string;
  cardTitle: string;
  cardBody: string;
}

/** One mineral's measured hourly sweat loss, and the top of the ruler it is plotted on. */
export interface IWaitlistSweatLoss {
  name: string;
  lowMg: number;
  highMg: number;
  axisMaxMg: number;
}

/** One row of the product facts card. */
export interface IWaitlistFactRow {
  name: string;
  amount: string;
}

/**
 * Every visitor-facing string on the waitlist page, kept in one place so an Indonesian set can
 * sit beside it later. Form error messages live with the validators in `subscriber-input.ts`.
 */
export const WAITLIST_COPY = {
  logoAlt: "WITHIN",
  instagramLabel: "WITHIN on Instagram, @withinrecovery",
  skipToCta: "Skip to the waitlist button",
  headline: "Take back what you lose in the heat.",
  subHeadline:
    "Electrolytes for training, recovery, and everything that comes after. Dosed to the milligram. Made in Indonesia. Built for the heat.",
  /** Shown only while the waitlist has a closing date. Without one the page, form and confirmation keep their launch wording. */
  earlyAccess: {
    lead: "The waitlist orders first.",
    sheetTitle: "Early access, and a free bottle for the first 50.",
    sheetBody: "Everyone on the list can order before we open to everyone. Be one of the first 50 from it to order, and a 550 ml WITHIN bottle comes with your order.",
    joinedNext: "You have early access. We will email you when it opens, before everyone else. Until then, go well.",
  },
  countdown: {
    label: "WAITLIST CLOSES IN",
    units: { days: "d", hours: "h", minutes: "m", seconds: "s" },
  },
  sachetAlt: "WITHIN orange electrolyte sachet",
  cta: "Join the waitlist",
  ctaOffer: "FREE BOTTLE · FIRST 50 ORDERS",
  ctaJoined: "You are on the list",
  claimSamples: "Claim your samples",
  closed: {
    title: "The waitlist is closed.",
    emailed: "Everyone on the list gets an email when early access opens.",
    emailedOnDate: "Everyone on the list gets an email.",
    opened: "Everyone on the list gets early access.",
    followUs: "Follow us to hear when we open to everyone.",
    follow: "Follow ",
    skipTo: "Skip to the Instagram link",
  },
  close: "Close",
  facts: {
    title: "Product facts",
    serving: "Per sachet",
    closeLabel: "Close product facts",
    electrolytesHeading: "ELECTROLYTES",
    sugarName: "Sugar",
    sugarAmount: "0.3 g",
    ingredientsName: "Clean ingredients",
    ingredientsAmount: "7",
    ingredients:
      "Sodium, potassium, magnesium, acidity regulator, orange extract, natural orange flavoring, natural sweetener.",
  },
  heat: {
    rangeJoiner: "to",
    unit: "mg",
    lossHeading: "LOST IN SWEAT, PER HOUR OF HARD TRAINING",
    sourceNote: "Measured in runners at approx. 30°C and 70% relative humidity.",
    sourceLabel: "Surapongchai et al., Nutrients (2021)",
    sourceUrl: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8072971/",
  },
  sheet: {
    title: "A free WITHIN bottle for the first 50.",
    offer: {
      body: "Join the list. Be one of the first 50 from it to order at launch, and a 550 ml WITHIN bottle comes with your order.",
      bottleAlt: "Black 550 ml WITHIN squeeze bottle",
    },
    nameLabel: "Name",
    namePlaceholder: "Your name",
    emailLabel: "Email",
    emailPlaceholder: "you@email.com",
    instagramLabel: "Instagram",
    instagramPlaceholder: "handle",
    submit: "Join the waitlist",
    submitting: "Joining",
  },
  joined: {
    titleBeforeName: "Thanks for being early",
    paragraphs: [
      "Not only for signing up. For the hours you put in before you ever heard of us, in heat that takes more than it should.",
      "We made WITHIN for the part of you that keeps going.",
    ],
    next: "Watch Instagram for the launch, then your inbox. Until then, go well.",
    signaturePlace: "JAKARTA",
    follow: "Follow ",
    edit: "Edit my details",
  },
} as const;

/** The confirmation headline, greeting the visitor by first name when there is one. */
export function formatJoinedTitle(firstName: string): string {
  const name = firstName.trim();
  const { titleBeforeName } = WAITLIST_COPY.joined;

  return name === "" ? `${titleBeforeName}.` : `${titleBeforeName}, ${name}.`;
}

/** "Early access opens 18 January, 10:00 WIB." */
function formatOpensOn(opensAt: string): string {
  return `Early access opens ${formatClosingShort(new Date(opensAt))}.`;
}

/** The dates in the early access line under the subline, or null while no closing date is set. */
export function formatEarlyAccess({ closesAt, opensAt }: IWaitlistWindow): string | null {
  if (closesAt === null) {
    return null;
  }
  const joinBy = `Join by ${formatClosingShort(new Date(closesAt))}`;

  return opensAt === null ? `${joinBy} for early access.` : `${joinBy}. ${formatOpensOn(opensAt)}`;
}

/** What the countdown counts to, for screen readers: "The waitlist closes 15 January, 23:59 WIB." */
export function formatClosesOn(closesAt: string): string {
  return `The waitlist closes ${formatClosingShort(new Date(closesAt))}.`;
}

/** The dates line in the form, or null while no closing date is set. */
export function formatFormDates({ closesAt, opensAt }: IWaitlistWindow): string | null {
  if (closesAt === null) {
    return null;
  }

  return opensAt === null ? formatClosesOn(closesAt) : `${formatClosesOn(closesAt)} ${formatOpensOn(opensAt)}`;
}

/** The confirmation's paragraphs. The last one says what comes next: early access by email, or the launch while no closing date is set. */
export function joinedParagraphs({ closesAt }: IWaitlistWindow): string[] {
  const { joined, earlyAccess } = WAITLIST_COPY;

  return [...joined.paragraphs, closesAt === null ? joined.next : earlyAccess.joinedNext];
}

/** What the closed page tells visitors: before early access has a date, between the two dates, and once it is up. */
export function formatClosedBody({ opensAt, isOpened }: IWaitlistWindow): string {
  const { closed } = WAITLIST_COPY;
  if (isOpened) {
    return `${closed.opened} ${closed.followUs}`;
  }

  return opensAt === null ? `${closed.emailed} ${closed.followUs}` : `${formatOpensOn(opensAt)} ${closed.emailedOnDate} ${closed.followUs}`;
}

/** What a signup gets after the closing date: "The waitlist closed on 15 January, 23:59 WIB." */
export function formatClosedMessage(closesAt: Date): string {
  return `The waitlist closed on ${formatClosingShort(closesAt)}.`;
}

/** The mineral rows of the product facts card. */
export const WAITLIST_ELECTROLYTES: IWaitlistFactRow[] = [
  { name: "Sodium", amount: "1,000 mg" },
  { name: "Potassium", amount: "250 mg" },
  { name: "Magnesium", amount: "50 mg" },
];

/** Measured sweat loss per hour, as a range. Carried over from the earlier page's research section. */
export const WAITLIST_SWEAT_LOSS: IWaitlistSweatLoss[] = [
  { name: "Sodium", lowMg: 900, highMg: 1250, axisMaxMg: 1600 },
  { name: "Potassium", lowMg: 125, highMg: 200, axisMaxMg: 400 },
];

/** Tile labels and card copy, in reading order: top left, then bottom right. */
export const WAITLIST_FEATURES: IWaitlistFeature[] = [
  {
    id: WaitlistFeatureId.Facts,
    labelLines: ["PRODUCT", "FACTS"],
    cardLabel: "PRODUCT FACTS",
    cardTitle: "Product facts",
    cardBody: "",
  },
  {
    id: WaitlistFeatureId.Heat,
    labelLines: ["MADE FOR", "THE HEAT"],
    cardLabel: "MADE FOR THE HEAT",
    cardTitle: "Built for Indonesian heat",
    cardBody:
      "Made for training in heat and humidity, where you sweat more and lose more. Give your body back what it spent.",
  },
];
