import { describe, expect, test } from "vitest";

import { classifyFailure } from "./email.service";

const body = (name: string, message = "") => JSON.stringify({ name, message });

describe("classifyFailure", () => {
  test.each([
    [429, body("daily_quota_exceeded"), { kind: "stopped", reason: "daily-quota" }],
    [429, body("monthly_quota_exceeded"), { kind: "stopped", reason: "monthly-quota" }],
    [429, body("rate_limit_exceeded"), { kind: "stopped", reason: "rate" }],
    [403, body("validation_error", "The getwithin.id domain is not verified."), { kind: "stopped", reason: "refused" }],
    [401, "not json", { kind: "stopped", reason: "refused" }],
  ])("%i %s stops the whole send", (status, text, outcome) => {
    expect(classifyFailure(status, text)).toEqual(outcome);
  });

  test("an unusable recipient is that address's problem alone", () => {
    const message = "Invalid `to` field. The email address needs to follow the `email@example.com` format.";

    expect(classifyFailure(422, body("validation_error", message))).toEqual({ kind: "bad-address", message });
  });

  test("a bad sender is everybody's problem", () => {
    expect(classifyFailure(422, body("validation_error", "Invalid `from` field."))).toEqual({ kind: "stopped", reason: "refused" });
  });

  test("a key used with other words means the first one went out; one still running is unclear", () => {
    expect(classifyFailure(409, body("invalid_idempotent_request"))).toEqual({ kind: "duplicate" });
    expect(classifyFailure(409, body("concurrent_idempotent_requests"))).toEqual({ kind: "unknown" });
  });

  test("a Resend outage is unclear, never a refusal", () => {
    expect(classifyFailure(500, body("application_error"))).toEqual({ kind: "unknown" });
    expect(classifyFailure(503, "<html>")).toEqual({ kind: "unknown" });
  });
});
