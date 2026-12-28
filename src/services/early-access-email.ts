import { formatClosingLong } from "@/app/utils/waitlist-window";

import { EARLY_ACCESS_EMAIL_COPY as COPY } from "./early-access-email-copy";
import { fill, type INoteEmail, type IRenderedEmail, renderNoteHtml, renderNoteText } from "./email-note";

/** Everything the early access email needs for one person. */
export interface IEarlyAccessEmailContext {
  /** As stored; a name that doesn't look like one is left out. */
  firstName: string | null;
  shopUrl: string;
  /** Null only in a preview or a test before a founder set them. */
  shopPassword: string | null;
  opensAt: Date | null;
  /** They came through a sample request rather than the waitlist form. */
  isSampler: boolean;
  unsubscribeUrl: string;
  now: Date;
}

/** Letters, with inner hyphens, apostrophes or a closing full stop. No digits, slashes or inner dots, so never a link. */
const NAME_PATTERN = /^\p{L}[\p{L}\p{M}'’-]{0,29}\.?$/u;

/**
 * The first name to greet, or null. The form takes any text for a name and any address, so a stranger could type an
 * advert as somebody else's name; only something shaped like a name is repeated back.
 */
export function greetingName(firstName: string | null): string | null {
  const candidate = firstName?.trim() ?? "";

  return NAME_PATTERN.test(candidate) ? candidate : null;
}

/** Renders the early access email. Pure: no sending, no database. */
export function renderEarlyAccessEmail(context: IEarlyAccessEmailContext): IRenderedEmail {
  const { opensAt, now } = context;
  const name = greetingName(context.firstName);
  const isOpen = opensAt !== null && opensAt <= now;
  const moment = isOpen ? COPY.open : COPY.upcoming;
  const opens = opensAt === null ? COPY.missing.opens : formatClosingLong(opensAt);
  const values = { name: name ?? "", opens, shop: new URL(context.shopUrl).host };

  const email: INoteEmail = {
    subject: name === null ? moment.subjectPlain : fill(moment.subject, values),
    preheader: fill(moment.preheader, values),
    headline: name === null ? COPY.headlinePlain : fill(COPY.headline, values),
    paragraphs: [moment.intro],
    details: [
      ...(isOpen ? [] : [{ label: COPY.opensLabel, value: opens, isMono: false }]),
      { label: COPY.passwordLabel, value: context.shopPassword ?? COPY.missing.password, isMono: true },
    ],
    steps: { label: COPY.stepsLabel, items: COPY.steps.map((step) => ({ title: step.title, body: fill(step.body, values) })) },
    closing: [...COPY.closing],
    button: { label: COPY.button, href: context.shopUrl, isPrimary: true },
  };
  const frame = {
    label: COPY.label,
    place: COPY.place,
    footer: context.isSampler ? COPY.samplerFooter : COPY.footer,
    unsubscribe: { label: COPY.unsubscribe, href: context.unsubscribeUrl },
  };

  return { subject: email.subject, html: renderNoteHtml(email, frame), text: renderNoteText(email, frame) };
}
