import { describe, expect, it } from "vitest";

import type { IWaitlistWindow } from "@/app/utils/waitlist-window";

import { formatClosedBody, formatClosedMessage, formatClosesOn, formatEarlyAccess, formatFormDates, formatJoinedTitle, joinedParagraphs } from "./waitlist-copy";

describe("formatJoinedTitle", () => {
  it("greets the person by first name", () => {
    expect(formatJoinedTitle("Bryan")).toBe("Thanks for being early, Bryan.");
  });

  it("keeps the name exactly as typed", () => {
    expect(formatJoinedTitle("bryan")).toBe("Thanks for being early, bryan.");
  });

  it("drops the comma and name when there is no first name", () => {
    expect(formatJoinedTitle("")).toBe("Thanks for being early.");
  });

  it("treats a whitespace-only name as missing", () => {
    expect(formatJoinedTitle("   ")).toBe("Thanks for being early.");
  });
});

describe("date lines", () => {
  const closesAt = "2027-01-15T16:59:00.000Z";
  const opensAt = "2027-01-18T03:00:00.000Z";
  const noDates: IWaitlistWindow = { closesAt: null, isClosed: false, opensAt: null, isOpened: false };
  const closingOnly: IWaitlistWindow = { ...noDates, closesAt };
  const both: IWaitlistWindow = { ...closingOnly, opensAt };

  it("names no date while none is set", () => {
    expect(formatEarlyAccess(noDates)).toBeNull();
    expect(formatFormDates(noDates)).toBeNull();
  });

  it("promises early access in the confirmation only while there is a closing date", () => {
    expect(joinedParagraphs(noDates).at(-1)).toBe("Watch Instagram for the launch, then your inbox. Until then, go well.");
    expect(joinedParagraphs(closingOnly).at(-1)).toBe("You have early access. We will email you when it opens, before everyone else. Until then, go well.");
  });

  it("names only the closing while early access has no date", () => {
    expect(formatEarlyAccess(closingOnly)).toBe("Join by 15 January, 23:59 WIB for early access.");
    expect(formatFormDates(closingOnly)).toBe("The waitlist closes 15 January, 23:59 WIB.");
    expect(formatClosesOn(closesAt)).toBe("The waitlist closes 15 January, 23:59 WIB.");
    expect(formatClosedMessage(new Date(closesAt))).toBe("The waitlist closed on 15 January, 23:59 WIB.");
  });

  it("names both once early access has a date", () => {
    expect(formatEarlyAccess(both)).toBe("Join by 15 January, 23:59 WIB. Early access opens 18 January, 10:00 WIB.");
    expect(formatFormDates(both)).toBe("The waitlist closes 15 January, 23:59 WIB. Early access opens 18 January, 10:00 WIB.");
  });

  it("tells closed-page visitors what comes next, before, between and after the dates", () => {
    const followUs = "Follow us to hear when we open to everyone.";

    expect(formatClosedBody({ ...closingOnly, isClosed: true })).toBe(`Everyone on the list gets an email when early access opens. ${followUs}`);
    expect(formatClosedBody({ ...both, isClosed: true })).toBe(`Early access opens 18 January, 10:00 WIB. Everyone on the list gets an email. ${followUs}`);
    expect(formatClosedBody({ ...both, isClosed: true, isOpened: true })).toBe(`Everyone on the list gets early access. ${followUs}`);
  });
});
