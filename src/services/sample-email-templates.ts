import { CONFIRM_WITHIN_HOURS, type IBankTransferDetails } from "@/app/utils/bank-transfer";

import { fill, type INoteEmail, type INoteFrame, type IRenderedEmail, renderNoteHtml, renderNoteText } from "./email-note";
import { SAMPLE_EMAIL_COPY } from "./sample-email-copy";

/** The moments a sampler hears from WITHIN. */
export enum SampleEmailKind {
  PaymentInstructions = "payment-instructions",
  Paid = "paid",
  Shipped = "shipped",
  Delivered = "delivered",
  Seeded = "seeded",
  FeedbackReminder = "feedback-reminder",
}

/** Everything a template needs; the notifier builds it from the request and shipment rows. */
export interface ISampleEmailContext {
  firstName: string;
  batchLabel: string | null;
  statusUrl: string;
  feedbackUrl: string;
  /** Set once a shipment exists. `name` is the courier service as the sampler chose it ("JNE Reguler"). */
  courier: {
    name: string;
    eta: string | null;
    waybillId: string | null;
    trackingLink: string | null;
  } | null;
  /**
   * Set for a bank-transfer request: its code, the amount as shown ("Rp 17.500"), the hold's end in Jakarta time, and
   * whether the sampler already tapped I've transferred.
   */
  transfer: {
    code: string;
    amount: string;
    deadline: string;
    isReported: boolean;
    /** This deployment's account, from env. */
    bank: IBankTransferDetails;
  } | null;
}

/**
 * How to pay a bank-transfer request: the amount, deadline and code, the account in a box, then the payment page. A
 * transfer already reported gets a short "we're checking" note instead. Never uses the typed name (see the copy).
 */
function paymentInstructionsEmail(context: ISampleEmailContext): INoteEmail {
  const copy = SAMPLE_EMAIL_COPY.paymentInstructions;
  const { transfer } = context;
  const button = { label: copy.button, href: context.statusUrl, isPrimary: true };
  if (transfer === null) {
    return { subject: copy.subject, preheader: copy.preheaderPlain, headline: copy.headline, paragraphs: [copy.withoutTransfer], button };
  }
  const values = { amount: transfer.amount, code: transfer.code, deadline: transfer.deadline, hours: String(CONFIRM_WITHIN_HOURS) };
  if (transfer.isReported) {
    return {
      subject: copy.reportedSubject,
      preheader: fill(copy.reportedPreheader, values),
      headline: copy.reportedHeadline,
      paragraphs: copy.reportedParagraphs.map((text) => fill(text, values)),
      button,
    };
  }

  return {
    subject: fill(copy.subject, values),
    preheader: fill(copy.preheader, values),
    headline: fill(copy.headline, values),
    paragraphs: copy.paragraphs.map((text) => fill(text, values)),
    details: [
      { label: copy.bankLabel, value: transfer.bank.bankName, isMono: false },
      { label: copy.holderLabel, value: transfer.bank.accountHolder, isMono: false },
      { label: copy.numberLabel, value: transfer.bank.accountNumber, isMono: true },
      { label: copy.amountLabel, value: transfer.amount, isMono: false },
      { label: copy.codeLabel, value: transfer.code, isMono: true },
    ],
    button,
  };
}

/** The check-in reminder: tap a star, land on the review with it filled in. */
function reminderEmail(context: ISampleEmailContext, name: Record<string, string>): INoteEmail {
  const copy = SAMPLE_EMAIL_COPY.feedbackReminder;

  return {
    subject: fill(copy.subject, name),
    preheader: fill(copy.preheader, name),
    headline: fill(copy.headline, name),
    paragraphs: copy.paragraphs.map((text) => fill(text, name)),
    stars: { hrefFor: (stars) => `${context.feedbackUrl}&rating=${stars}`, labelFor: (stars) => fill(copy.starLabel, { stars: String(stars) }), low: copy.low, high: copy.high, note: copy.note },
  };
}

function shippedEmail(context: ISampleEmailContext, name: Record<string, string>): INoteEmail {
  const copy = SAMPLE_EMAIL_COPY.shipped;
  const { courier } = context;
  // The ETA sits mid-sentence, so Biteship's "A few days" fallback must read "a few days".
  const eta = courier?.eta ?? "";
  const values = { ...name, courier: courier?.name ?? "", eta: eta.charAt(0).toLowerCase() + eta.slice(1), waybill: courier?.waybillId ?? "" };
  const intro = courier === null ? copy.withoutCourier : courier.eta ? copy.withCourierAndEta : copy.withCourier;
  const preheader =
    courier === null ? copy.preheaderPlain : courier.waybillId ? copy.preheaderWithWaybill : courier.eta ? copy.preheaderWithEta : copy.preheaderPlain;

  return {
    subject: fill(copy.subject, values),
    preheader: fill(preheader, values),
    headline: fill(copy.headline, values),
    paragraphs: [fill(intro, values)],
    waybill:
      courier === null
        ? undefined
        : { label: copy.waybillLabel, value: courier.waybillId, pending: copy.waybillPending },
    // Without a tracking link yet, the status page is where the waybill and tracking show up.
    button: { label: copy.button, href: courier?.trackingLink ?? context.statusUrl, isPrimary: true },
  };
}

function noteFor(kind: SampleEmailKind, context: ISampleEmailContext): INoteEmail {
  const name = { name: context.firstName, batch: context.batchLabel ?? "" };
  if (kind === SampleEmailKind.Shipped) {
    return shippedEmail(context, name);
  }
  if (kind === SampleEmailKind.FeedbackReminder) {
    return reminderEmail(context, name);
  }
  if (kind === SampleEmailKind.PaymentInstructions) {
    return paymentInstructionsEmail(context);
  }

  const copy = { [SampleEmailKind.Paid]: SAMPLE_EMAIL_COPY.paid, [SampleEmailKind.Delivered]: SAMPLE_EMAIL_COPY.delivered, [SampleEmailKind.Seeded]: SAMPLE_EMAIL_COPY.seeded }[kind];
  const href = kind === SampleEmailKind.Paid ? context.statusUrl : context.feedbackUrl;

  return {
    subject: fill(copy.subject, name),
    preheader: fill(copy.preheader, name),
    headline: fill(copy.headline, name),
    paragraphs: copy.paragraphs.map((text) => fill(text, name)),
    button: { label: copy.button, href, isPrimary: true },
  };
}

/** Renders one of the six emails for a sampler. Pure: no sending, no database. */
export function renderSampleEmail(kind: SampleEmailKind, context: ISampleEmailContext): IRenderedEmail {
  const email = noteFor(kind, context);
  const frame: INoteFrame = {
    label: context.batchLabel === null ? "SAMPLE" : `SAMPLE ${context.batchLabel}`,
    place: SAMPLE_EMAIL_COPY.place,
    footer: SAMPLE_EMAIL_COPY.footer,
  };

  return { subject: email.subject, html: renderNoteHtml(email, frame), text: renderNoteText(email, frame) };
}
