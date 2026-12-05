import { describe, expect, it } from "vitest";
import { rhythm, weekStart } from "./streak";
import type { FoundEntry } from "./types";

const cap = (key: string, d: string): FoundEntry => ({ key, status: "captured", annual: 1, identifiedAt: d, capturedAt: d });
const dis = (key: string, d: string): FoundEntry => ({ key, status: "dismissed", annual: 1, identifiedAt: d, dismissedAt: d });

describe("weekly rhythm", () => {
  it("weeks start on Monday", () => {
    expect(weekStart("2026-12-05")).toBe("2026-11-30"); // Saturday
    expect(weekStart("2026-11-30")).toBe("2026-11-30"); // Monday
    expect(weekStart("2026-12-06")).toBe("2026-11-30"); // Sunday
    expect(weekStart("2027-01-01")).toBe("2026-12-28"); // across the year
  });
  it("counts done and set-aside weeks, not identified ones", () => {
    const r = rhythm(
      [cap("a", "2026-11-17"), dis("b", "2026-11-24"), { key: "c", status: "identified", annual: 1, identifiedAt: "2026-12-01" }],
      "2026-12-05",
    );
    expect(r.actedThisWeek).toBe(false);
    expect(r.streak).toBe(2); // last week and the week before; this week still open
    expect(r.weeks.at(-1)).toEqual({ start: "2026-11-30", acted: false, current: true });
  });
  it("includes this week once acted, and a gap ends the streak", () => {
    const r = rhythm([cap("a", "2026-11-03"), cap("b", "2026-11-24"), cap("c", "2026-12-02")], "2026-12-05");
    expect(r.actedThisWeek).toBe(true);
    expect(r.streak).toBe(2);
  });
  it("is zero with no history", () => {
    expect(rhythm([], "2026-12-05").streak).toBe(0);
  });
});
