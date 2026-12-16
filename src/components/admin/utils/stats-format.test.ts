import { describe, expect, test } from "vitest";

import { countOf } from "./stats-format";

describe("countOf", () => {
  test("uses the singular for one and the plural otherwise", () => {
    expect(countOf(1, "person", "people")).toBe("1 person");
    expect(countOf(0, "person", "people")).toBe("0 people");
    expect(countOf(12, "box", "boxes")).toBe("12 boxes");
  });
});
