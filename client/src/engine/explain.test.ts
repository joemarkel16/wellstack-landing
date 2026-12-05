import { describe, expect, it } from "vitest";
import { SOURCES, WHY } from "./explain";
import { moneyFound, type OpportunityCode } from "./moneyFound";
import { firstJobProfile } from "./types";

const CODES: OpportunityCode[] = ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F11", "F12", "F13", "F14", "F15"];

describe("why this works", () => {
  it("explains every kind of move", () => {
    for (const c of CODES) expect(WHY[c]?.length, c).toBeGreaterThan(80);
  });
  it("stays general: no products, no instructions to buy or sell, no 'should'", () => {
    const text = Object.values(WHY).join(" ").toLowerCase();
    for (const w of [" buy ", " sell ", "index fund", "etf", "vanguard", "fidelity", "schwab", "you should", "guaranteed"]) expect(text).not.toContain(w);
  });
  it("keeps each one short enough to read on a phone", () => {
    for (const c of CODES) expect(WHY[c].split(/(?<=[.!?])\s+/).length, c).toBeLessThanOrEqual(3);
  });
  it("is attached to every move Money Found returns", () => {
    const mf = moneyFound(firstJobProfile(), "2026-12-07");
    for (const o of [...mf.open, ...mf.captured]) expect(o.why, o.key).toBe(WHY[o.code]);
    expect(mf.open.find((o) => o.code === "F2")!.source).toMatchObject({ verified: false });
  });
  it("only calls a source checked when it was read from the official text, with a date", () => {
    for (const [c, s] of Object.entries(SOURCES)) {
      if (s!.verified) expect(s!.checked, c).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      else expect(s!.checked, c).toBeUndefined();
      expect(s!.text, c).not.toMatch(/read \d{4}/);
    }
    expect(SOURCES.F12).toMatchObject({ verified: true });
    expect(SOURCES.F2).toMatchObject({ verified: false });
  });
});
