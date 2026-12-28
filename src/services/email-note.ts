import { SITE_URL } from "@/lib/site";

/** A rendered email: subject plus html and plain-text bodies. */
export interface IRenderedEmail {
  subject: string;
  html: string;
  text: string;
}

/** Escapes the five characters that matter inside html text and attributes. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Five tappable stars, each opening the review with that rating filled in, plus a line underneath. */
export interface IStarRow {
  /** "3 out of 5", for screen readers and the plain-text body. */
  labelFor: (stars: number) => string;
  hrefFor: (stars: number) => string;
  low: string;
  high: string;
  note: string;
}

/** One row of a details box: a small label over its value, in the mono face when it is typed into a bank app. */
export interface IDetailRow {
  label: string;
  value: string;
  isMono: boolean;
}

/** Numbered instructions under a small label. */
export interface IStepList {
  label: string;
  items: Array<{ title: string; body: string }>;
}

/** What surrounds a note: the small label over the headline, the place beside the logo, and the lines under the card. */
export interface INoteFrame {
  label: string;
  place: string;
  footer: string;
  /** Marketing email only: the visible way out, after the footer. */
  unsubscribe?: { label: string; href: string };
}

/** One email in the shared "note" layout: headline, paragraphs, then an optional waybill box, details box, steps, closing lines, star row or button. */
export interface INoteEmail {
  subject: string;
  preheader: string;
  headline: string;
  paragraphs: string[];
  waybill?: { label: string; value: string | null; pending: string };
  details?: IDetailRow[];
  steps?: IStepList;
  /** Paragraphs after the steps, above the button. */
  closing?: string[];
  stars?: IStarRow;
  button?: { label: string; href: string; isPrimary: boolean };
}

const STAR_COUNT = 5;

const INK = "#191919";
const MIST = "#f2f2f2";
const MUTED = "#6b6b6b";
const ORANGE = "#ff8326";
const LINE = "#dcdcdc";
const FONT = "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "'SFMono-Regular',Menlo,Consolas,monospace";

/** Replaces every `{key}` the values name; an unknown key stays as written. */
export function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
}

function renderParagraphs(texts: string[]): string {
  return texts
    .map((text) => `<p style="margin:0 0 16px;font-family:${FONT};font-size:17px;line-height:26px;color:${INK};">${escapeHtml(text)}</p>`)
    .join("");
}

/** Numbered steps: an ink square with the number, then a bold line over its explanation. */
function renderSteps(steps: IStepList): string {
  const rows = steps.items
    .map(
      (step, index) =>
        `<tr><td width="40" valign="top" style="width:40px;padding:0 0 18px;vertical-align:top;"><div style="width:26px;height:26px;background:${INK};font-family:${FONT};font-size:13px;line-height:26px;font-weight:700;color:${MIST};text-align:center;">${index + 1}</div></td>` +
        `<td valign="top" style="padding:0 0 18px;vertical-align:top;font-family:${FONT};font-size:16px;line-height:24px;color:${INK};"><strong style="font-weight:600;">${escapeHtml(step.title)}</strong><br>${escapeHtml(step.body)}</td></tr>`
    )
    .join("");

  return (
    `<p style="margin:12px 0 14px;font-family:${FONT};font-size:12px;line-height:16px;font-weight:700;letter-spacing:0.06em;color:${MUTED};">${escapeHtml(steps.label)}</p>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>`
  );
}

/** The html body of one note. */
export function renderNoteHtml(email: INoteEmail, frame: INoteFrame): string {
  const paragraphs = renderParagraphs(email.paragraphs);
  const waybill =
    email.waybill === undefined
      ? ""
      : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;background:${MIST};"><tr><td style="padding:14px 16px;">` +
        `<div style="font-family:${FONT};font-size:12px;line-height:16px;font-weight:700;letter-spacing:0.06em;color:${MUTED};padding-bottom:4px;">${escapeHtml(email.waybill.label)}</div>` +
        (email.waybill.value === null
          ? `<div style="font-family:${FONT};font-size:15px;line-height:22px;color:${INK};">${escapeHtml(email.waybill.pending)}</div>`
          : `<div style="font-family:${MONO};font-size:18px;line-height:24px;font-weight:500;color:${INK};letter-spacing:0.02em;">${escapeHtml(email.waybill.value)}</div>`) +
        `</td></tr></table>`;
  const details =
    email.details === undefined
      ? ""
      : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;background:${MIST};"><tr><td style="padding:14px 16px;">` +
        email.details
          .map(
            (row, index) =>
              `<div style="font-family:${FONT};font-size:12px;line-height:16px;font-weight:700;letter-spacing:0.06em;color:${MUTED};padding:${index === 0 ? 0 : 12}px 0 4px;">${escapeHtml(row.label)}</div>` +
              (row.isMono
                ? `<div style="font-family:${MONO};font-size:18px;line-height:24px;font-weight:500;color:${INK};letter-spacing:0.02em;">${escapeHtml(row.value)}</div>`
                : `<div style="font-family:${FONT};font-size:15px;line-height:22px;color:${INK};">${escapeHtml(row.value)}</div>`)
          )
          .join("") +
        `</td></tr></table>`;
  const { button } = email;
  const buttonHtml =
    button === undefined
      ? ""
      : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 4px;"><tr><td style="background:${button.isPrimary ? ORANGE : INK};">` +
        `<a href="${escapeHtml(button.href)}" style="display:block;padding:16px 20px;font-family:${FONT};font-size:16px;line-height:20px;font-weight:600;color:${button.isPrimary ? INK : MIST};text-decoration:none;">` +
        `${escapeHtml(button.label)}<span style="float:right;">&rarr;</span></a></td></tr></table>`;
  const unsubscribe =
    frame.unsubscribe === undefined
      ? ""
      : ` <a href="${escapeHtml(frame.unsubscribe.href)}" style="color:${MUTED};text-decoration:underline;">${escapeHtml(frame.unsubscribe.label)}</a>`;
  const logo = escapeHtml(`${SITE_URL}/brand/within-logotype.png`);

  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(email.subject)}</title></head>` +
    `<body style="margin:0;padding:0;background:${MIST};">` +
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(email.preheader)}</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${MIST};"><tr><td align="center" style="padding:24px 12px;">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-top:6px solid ${INK};"><tr><td style="padding:32px 28px 28px;">` +
    `<p style="margin:0 0 10px;font-family:${FONT};font-size:12px;line-height:16px;font-weight:700;letter-spacing:0.06em;color:${MUTED};">${escapeHtml(frame.label.toUpperCase())}</p>` +
    `<h1 style="margin:0 0 20px;font-family:${FONT};font-size:30px;line-height:36px;font-weight:400;letter-spacing:-0.02em;color:${INK};">${escapeHtml(email.headline)}</h1>` +
    paragraphs + waybill + details + (email.steps === undefined ? "" : renderSteps(email.steps)) + renderParagraphs(email.closing ?? []) + (email.stars === undefined ? "" : renderStars(email.stars)) + buttonHtml +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:28px;border-top:1px solid ${LINE};"><tr>` +
    `<td style="padding-top:12px;"><img src="${logo}" alt="WITHIN" height="13" style="height:13px;width:auto;display:block;border:0;"></td>` +
    `<td align="right" style="padding-top:12px;font-family:${FONT};font-size:12px;font-weight:700;letter-spacing:0.06em;color:${MUTED};">${escapeHtml(frame.place)}</td></tr></table>` +
    `</td></tr></table>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;"><tr><td style="padding:16px 28px;font-family:${FONT};font-size:12px;line-height:18px;color:${MUTED};">${escapeHtml(frame.footer)}${unsubscribe}</td></tr></table>` +
    `</td></tr></table></body></html>`
  );
}

/** The star row as html: outline stars as plain text (U+2606), which every mail client shows without images. */
function renderStars(stars: IStarRow): string {
  const cells = Array.from({ length: STAR_COUNT }, (_, index) => {
    const count = index + 1;
    const label = escapeHtml(stars.labelFor(count));
    return (
      `<td align="center" style="padding:0 2px;"><a href="${escapeHtml(stars.hrefFor(count))}" title="${label}" aria-label="${label}" ` +
      `style="display:block;width:52px;font-family:Arial,Helvetica,sans-serif;font-size:44px;line-height:52px;color:${INK};text-decoration:none;">&#9734;</a></td>`
    );
  }).join("");

  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:8px auto 0;"><tr>${cells}</tr></table>` +
    `<table role="presentation" cellpadding="0" cellspacing="0" align="center" width="280" style="margin:2px auto 20px;"><tr>` +
    `<td style="font-family:${FONT};font-size:12px;line-height:16px;color:${MUTED};">${escapeHtml(stars.low)}</td>` +
    `<td align="right" style="font-family:${FONT};font-size:12px;line-height:16px;color:${MUTED};">${escapeHtml(stars.high)}</td></tr></table>` +
    `<p style="margin:0 0 4px;font-family:${FONT};font-size:14px;line-height:21px;color:${MUTED};">${escapeHtml(stars.note)}</p>`
  );
}

/** The plain-text body of one note. */
export function renderNoteText(email: INoteEmail, frame: INoteFrame): string {
  const waybill =
    email.waybill === undefined ? [] : [email.waybill.value === null ? email.waybill.pending : `${email.waybill.label}: ${email.waybill.value}`];
  const { stars } = email;
  const starLines =
    stars === undefined
      ? []
      : [
          Array.from({ length: STAR_COUNT }, (_, index) => `${stars.labelFor(index + 1)}: ${stars.hrefFor(index + 1)}`).join("\n"),
          stars.note,
        ];
  const button = email.button === undefined ? [] : [`${email.button.label}: ${email.button.href}`];
  const details = email.details === undefined ? [] : [email.details.map((row) => `${row.label}: ${row.value}`).join("\n")];

  const steps =
    email.steps === undefined ? [] : [email.steps.label, email.steps.items.map((step, index) => `${index + 1}. ${step.title} ${step.body}`).join("\n")];
  const unsubscribe = frame.unsubscribe === undefined ? [] : [`${frame.unsubscribe.label}: ${frame.unsubscribe.href}`];

  return [email.headline, ...email.paragraphs, ...waybill, ...details, ...steps, ...(email.closing ?? []), ...starLines, ...button, `WITHIN, ${frame.place}`, frame.footer, ...unsubscribe].join("\n\n");
}
