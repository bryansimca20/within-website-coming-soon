import { describe, expect, test } from "vitest";

import { EMPTY_SAMPLE_REQUEST_INPUT } from "@/app/utils/sample-request-input";

import { parseSampleDraft } from "./sample-draft-storage";

describe("parseSampleDraft", () => {
  test("restores known text fields and drops anything else", () => {
    const raw = JSON.stringify({ fullName: "Rina", email: "rina@example.com", shippingFee: 9000, injected: "x" });

    expect(parseSampleDraft(raw)).toEqual({ ...EMPTY_SAMPLE_REQUEST_INPUT, fullName: "Rina", email: "rina@example.com" });
  });

  test("gives up on nothing stored, broken JSON or a non-object", () => {
    expect(parseSampleDraft(null)).toBeNull();
    expect(parseSampleDraft("{oops")).toBeNull();
    expect(parseSampleDraft("null")).toBeNull();
    expect(parseSampleDraft('"text"')).toBeNull();
  });
});
