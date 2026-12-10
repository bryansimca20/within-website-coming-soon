import { EMPTY_SAMPLE_REQUEST_INPUT, type ISampleRequestInput } from "@/app/utils/sample-request-input";

const STORAGE_KEY = "within:sample-draft";

/** A stored draft as form values: known fields with string values only, every other field empty. Null when unreadable. */
export function parseSampleDraft(raw: string | null): ISampleRequestInput | null {
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const draft: ISampleRequestInput = { ...EMPTY_SAMPLE_REQUEST_INPUT };
    for (const key of Object.keys(draft) as Array<keyof ISampleRequestInput>) {
      const value = (parsed as Record<string, unknown>)[key];
      if (typeof value === "string") draft[key] = value;
    }
    return draft;
  } catch {
    return null;
  }
}

/** The answers this tab saved before a reload, or the empty form. Session storage dies with the tab. */
export function readSampleDraft(): ISampleRequestInput {
  if (typeof window === "undefined") return EMPTY_SAMPLE_REQUEST_INPUT;
  try {
    return parseSampleDraft(window.sessionStorage.getItem(STORAGE_KEY)) ?? EMPTY_SAMPLE_REQUEST_INPUT;
  } catch {
    return EMPTY_SAMPLE_REQUEST_INPUT;
  }
}

/** Saves the answers so far and hands them back. Saves nothing when storage is unavailable, as in some private windows. */
export function storeSampleDraft(values: ISampleRequestInput): ISampleRequestInput {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(values));
  } catch {
    // Storage unavailable: the form still works, it just forgets on reload.
  }
  return values;
}

/** Forgets the draft once a box is held, so the next visit starts clean. */
export function clearSampleDraft(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing stored.
  }
}
