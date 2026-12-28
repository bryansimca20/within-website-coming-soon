import { describe, expect, it } from "vitest";

import {
  formatClosingLong,
  formatClosingShort,
  isWaitlistClosed,
  parseJakartaInputValue,
  toJakartaInputValue,
  toWaitlistWindow,
} from "./waitlist-window";

const CLOSES_AT = new Date("2027-01-15T16:59:00.000Z");

describe("isWaitlistClosed", () => {
  it("stays open while no date is set", () => {
    expect(isWaitlistClosed(null, new Date("2099-01-01T00:00:00Z"))).toBe(false);
  });

  it("is open until the closing minute and closed from it on", () => {
    expect(isWaitlistClosed(CLOSES_AT, new Date("2027-01-15T16:58:59.999Z"))).toBe(false);
    expect(isWaitlistClosed(CLOSES_AT, CLOSES_AT)).toBe(true);
    expect(isWaitlistClosed(CLOSES_AT, new Date("2027-01-16T00:00:00Z"))).toBe(true);
  });
});

describe("toWaitlistWindow", () => {
  it("carries the date as an ISO string", () => {
    expect(toWaitlistWindow(CLOSES_AT, new Date("2027-01-01T00:00:00Z"))).toEqual({ closesAt: "2027-01-15T16:59:00.000Z", isClosed: false });
    expect(toWaitlistWindow(null, new Date())).toEqual({ closesAt: null, isClosed: false });
  });
});

describe("parseJakartaInputValue", () => {
  it("reads the value as Jakarta time, with or without seconds", () => {
    expect(parseJakartaInputValue("2027-01-15T23:59")).toEqual(CLOSES_AT);
    expect(parseJakartaInputValue("2027-01-15T23:59:00")).toEqual(CLOSES_AT);
  });

  it("round-trips through the input value, across midnight UTC", () => {
    expect(toJakartaInputValue(CLOSES_AT)).toBe("2027-01-15T23:59");
    expect(toJakartaInputValue(new Date("2027-01-15T17:30:00Z"))).toBe("2027-01-16T00:30");
  });

  it.each(["", "soon", "2027-01-15", "2027-02-30T10:00", "2027-01-15T24:30", "2027-13-01T10:00", "2027-01-15T23:59Z"])("refuses %j", (value) => {
    expect(parseJakartaInputValue(value)).toBeNull();
  });
});

describe("closing date wording", () => {
  it("names the day and time in Jakarta time", () => {
    expect(formatClosingShort(CLOSES_AT)).toBe("15 January, 23:59 WIB");
    expect(formatClosingLong(CLOSES_AT)).toBe("Friday 15 January 2027, 23:59 WIB");
  });
});
