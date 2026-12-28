import { describe, expect, it } from "vitest";

import {
  formatClosingLong,
  formatClosingShort,
  isWaitlistClosed,
  parseJakartaInputValue,
  secondsUntil,
  splitCountdown,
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
  const OPENS_AT = new Date("2027-01-18T03:00:00.000Z");

  it("carries the dates as ISO strings", () => {
    expect(toWaitlistWindow({ closesAt: CLOSES_AT, opensAt: null }, new Date("2027-01-01T00:00:00Z"))).toEqual({
      closesAt: "2027-01-15T16:59:00.000Z",
      isClosed: false,
      opensAt: null,
      isOpened: false,
    });
    expect(toWaitlistWindow({ closesAt: null, opensAt: null }, new Date())).toEqual({ closesAt: null, isClosed: false, opensAt: null, isOpened: false });
  });

  it("tells the days between the closing and the opening apart from early access itself", () => {
    const dates = { closesAt: CLOSES_AT, opensAt: OPENS_AT };

    expect(toWaitlistWindow(dates, new Date("2027-01-17T00:00:00Z"))).toMatchObject({ isClosed: true, isOpened: false });
    expect(toWaitlistWindow(dates, OPENS_AT)).toMatchObject({ isClosed: true, isOpened: true });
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

describe("countdown", () => {
  const text = (seconds: number) => splitCountdown(seconds).map((part) => part.value).join(":");

  it("counts whole seconds and stops at zero exactly when the waitlist closes", () => {
    expect(secondsUntil(CLOSES_AT, new Date("2027-01-14T16:58:59Z"))).toBe(86_401);
    expect(secondsUntil(CLOSES_AT, new Date("2027-01-15T16:58:59.999Z"))).toBe(1);
    expect(secondsUntil(CLOSES_AT, CLOSES_AT)).toBe(0);
    expect(secondsUntil(CLOSES_AT, new Date("2027-01-16T00:00:00Z"))).toBe(0);
  });

  it("splits into days, hours, minutes and seconds, without days on the last day", () => {
    expect(text(17 * 86_400 + 9 * 3600 + 5 * 60 + 3)).toBe("17:09:05:03");
    expect(text(86_400)).toBe("1:00:00:00");
    expect(text(86_399)).toBe("23:59:59");
    expect(text(0)).toBe("00:00:00");
  });
});

describe("closing date wording", () => {
  it("names the day and time in Jakarta time", () => {
    expect(formatClosingShort(CLOSES_AT)).toBe("15 January, 23:59 WIB");
    expect(formatClosingLong(CLOSES_AT)).toBe("Friday 15 January 2027, 23:59 WIB");
  });
});
