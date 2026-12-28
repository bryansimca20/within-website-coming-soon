import { describe, expect, it } from "vitest";

import { formatClosedMessage, formatClosesOn, formatEarlyAccess, formatJoinedTitle, WAITLIST_COPY } from "./waitlist-copy";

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

describe("closing date lines", () => {
  const closesAt = "2027-01-15T16:59:00.000Z";

  it("names the date once there is one", () => {
    expect(formatEarlyAccess(closesAt)).toBe("Early access opens 15 January, 23:59 WIB.");
    expect(formatClosesOn(closesAt)).toBe("Early access opens 15 January, 23:59 WIB. The list closes at that moment.");
    expect(formatClosedMessage(new Date(closesAt))).toBe("The waitlist closed on 15 January, 23:59 WIB.");
  });

  it("names no date while none is set", () => {
    expect(formatEarlyAccess(null)).toBe(WAITLIST_COPY.earlyAccess.join);
  });
});
