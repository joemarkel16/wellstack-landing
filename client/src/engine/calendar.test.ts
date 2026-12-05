import { describe, expect, it } from "vitest";
import { moneyCalendar, toIcs } from "./calendar";
import { moneyFound } from "./moneyFound";
import { emptyProfile, firstJobProfile, type Profile } from "./types";

const cal = (p: Profile, today: string) => moneyCalendar(p, moneyFound(p, today), today);

describe("the money calendar", () => {
  it("lays out the year ahead for the sample member, in date order", () => {
    const ev = cal(firstJobProfile(), "2026-12-07");
    const ids = ev.map((e) => `${e.id}@${e.date}`);
    expect(ids).toEqual(expect.arrayContaining(["match-new-year@2027-01-02", "withholding@2027-01-10", "forms@2027-01-31", "filing@2027-04-15"]));
    expect(ev.map((e) => e.date)).toEqual([...ev.map((e) => e.date)].sort());
    expect(ev.find((e) => e.id === "match-new-year")!.target).toEqual({ name: "move", key: "F1" });
  });
  it("names the tax moves to claim on the return, and the EITC refund timing", () => {
    const p = emptyProfile();
    p.about.age = 30;
    p.income = { grossAnnual: 24000, monthlyNet: 1700 };
    Object.assign(p.benefits, { qualifyingChildren: 1, eitcLastYear: "no", educationPaid: 0 });
    const filing = cal(p, "2026-12-07").find((e) => e.id === "filing")!;
    expect(filing.detail).toContain("Earned Income Tax Credit");
    expect(filing.detail).toContain("mid-February");
    expect(filing.target).toEqual({ name: "move", key: "F12" });
  });
  it("names only the accounts the user has, and the Saver's Credit only when it applies", () => {
    const maya = cal(firstJobProfile(), "2026-12-07").find((e) => e.id === "contribution-deadline")!;
    expect(maya.title).toBe("Last day for 2026 IRA contributions"); // HSA not opened yet
    expect(maya.detail).not.toContain("Saver's Credit"); // income too high for it
    const p = emptyProfile();
    p.about.age = 24;
    p.income = { grossAnnual: 20000, monthlyNet: 1500 };
    p.retirement.otherMonthly = 200;
    Object.assign(p.benefits, { hsaEligible: true, hsaOpened: true });
    const low = cal(p, "2026-12-07").find((e) => e.id === "contribution-deadline")!;
    expect(low.title).toBe("Last day for 2026 IRA and HSA contributions");
    expect(low.detail).toContain("Saver's Credit");
  });
  it("drops the filing deadline once it has passed, and never looks more than a year out", () => {
    const ev = cal(firstJobProfile(), "2027-05-01");
    expect(ev.some((e) => e.id === "filing")).toBe(false);
    for (const e of ev) expect(e.date <= "2028-05-01").toBe(true);
  });
  it("adds open enrollment once the user says when it is", () => {
    const p = firstJobProfile();
    expect(cal(p, "2026-12-07").some((e) => e.id === "open-enrollment")).toBe(false);
    p.benefits.openEnrollmentMonth = 11;
    const oe = cal(p, "2026-12-07").find((e) => e.id === "open-enrollment")!;
    expect(oe.date).toBe("2027-11-01");
    expect(oe.detail).toContain("open the HSA");
    expect(oe.detail).toContain("student-loan match");
  });
  it("reminds a year after a state search", () => {
    const p = firstJobProfile();
    p.forgotten.places = [{ code: "OH", searchedAt: "2026-02-01" }];
    expect(cal(p, "2026-12-07").find((e) => e.id === "search-OH")).toMatchObject({ date: "2027-02-02", title: "Search Ohio again" });
  });
  it("shows renewals in the next month only, clamped to the month's end", () => {
    const p = firstJobProfile();
    p.recurring = [
      { id: "a", name: "Cloud storage", monthly: 2.99, status: "active", cadence: "monthly", lastSeen: "2026-11-30" },
      { id: "b", name: "Old", monthly: 5, status: "cancelled", cadence: "monthly", lastSeen: "2026-11-20" },
      { id: "c", name: "Meal kit", monthly: 130, status: "active", cadence: "weekly", lastSeen: "2026-12-01" },
    ];
    const r = cal(p, "2026-12-07").filter((e) => e.kind === "renewal");
    expect(r.map((e) => [e.title, e.date])).toEqual([["Cloud storage renews", "2026-12-30"]]);
    p.recurring = [{ id: "a", name: "X", monthly: 1, status: "active", cadence: "monthly", lastSeen: "2027-01-31" }];
    expect(cal(p, "2027-02-01").find((e) => e.kind === "renewal")!.date).toBe("2027-02-28");
  });
  it("asks nothing of an empty profile beyond the deadline", () => {
    expect(cal(emptyProfile(), "2026-12-07").map((e) => e.id)).toEqual(["filing"]);
  });
});

describe("calendar file", () => {
  const ev = cal(firstJobProfile(), "2026-12-07");
  const ics = toIcs(ev, "2026-12-07T10:11:12.345Z");
  it("is valid iCalendar: CRLF, all-day dates, one event each", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.split("BEGIN:VEVENT").length - 1).toBe(ev.length);
    expect(ics).toContain("DTSTART;VALUE=DATE:20270415\r\nDTEND;VALUE=DATE:20270416");
    expect(ics).toContain("DTSTAMP:20261207T101112Z");
    expect(ics).not.toMatch(/[^\r]\n/);
  });
  it("folds long lines at 75 octets and escapes commas and semicolons", () => {
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toMatch(/DESCRIPTION:.*\\,/);
    const odd = toIcs([{ id: "x", date: "2027-01-01", title: "A; B, C\\D", detail: "é".repeat(80), kind: "tax" }], "2026-12-07T00:00:00Z");
    expect(odd).toContain(String.raw`SUMMARY:A\; B\, C\\D`);
    for (const line of odd.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(odd.replace(/\r\n /g, "")).toContain("é".repeat(80));
  });
});

describe("calendar file safety", () => {
  it("can't be given extra properties through a name with line breaks", () => {
    const evil = "Gym\rEND:VEVENT\r\nBEGIN:VEVENT\nSUMMARY:Pay now x\u0007";
    const ics = toIcs([{ id: "x", date: "2027-01-01", title: evil, detail: evil, kind: "renewal" }], "2026-12-07T00:00:00Z");
    const lines = ics.replace(/\r\n /g, "").split("\r\n"); // unfold, then real lines only
    expect(lines.filter((l) => l === "BEGIN:VEVENT")).toHaveLength(1);
    expect(lines.filter((l) => l.startsWith("SUMMARY:"))).toHaveLength(1);
    expect(lines.filter((l) => l.startsWith("END:VEVENT"))).toHaveLength(1);
    expect(ics).not.toMatch(/\r(?!\n)/);
    expect(ics).not.toContain("\u0007");
  });
});

describe("job change dates", () => {
  it("adds the last day and the start date until Owed is switched to the new job", async () => {
    const { emptyProfile } = await import("./types");
    const { moneyFound } = await import("./moneyFound");
    const { moneyCalendar } = await import("./calendar");
    const p = emptyProfile();
    p.jobChange = { startedAt: "2026-12-05", leaving: { employer: "Acme", lastDay: "2026-12-19", fsaBalance: 640 }, joining: { employer: "Beta", startDate: "2027-01-04" }, done: [] };
    const ev = moneyCalendar(p, moneyFound(p, "2026-12-05"), "2026-12-05");
    expect(ev.find((e) => e.id === "job-last-day")).toMatchObject({ date: "2026-12-19", title: "Last day at Acme", target: { name: "jobchange" } });
    expect(ev.find((e) => e.id === "job-last-day")!.detail).toContain("$640");
    expect(ev.find((e) => e.id === "job-start")).toMatchObject({ date: "2027-01-04", title: "Start at Beta" });
    p.jobChange.appliedAt = "2026-12-05";
    const after = moneyCalendar(p, moneyFound(p, "2026-12-05"), "2026-12-05").map((e) => e.id);
    expect(after).toContain("job-last-day");
    expect(after).not.toContain("job-start");
  });
});

describe("held match", () => {
  it("no new-year contribution reminder while the month doesn't balance", async () => {
    const { emptyProfile } = await import("./types");
    const { moneyFound } = await import("./moneyFound");
    const { moneyCalendar } = await import("./calendar");
    const p = emptyProfile();
    p.income = { monthlyNet: 3000, grossAnnual: 50000 };
    p.expenses = [{ id: "r", name: "Rent", monthly: 3000, kind: "need" }];
    p.debts = [{ id: "c", name: "Card", kind: "card", balance: 4000, apr: 26, minPayment: 120 }];
    p.retirement = { ...p.retirement, contributionPct: 2, matchTiers: [{ rate: 1, upToPct: 5 }] };
    const ids = (q: typeof p) => moneyCalendar(q, moneyFound(q, "2026-12-05"), "2026-12-05").map((e) => e.id);
    expect(ids(p)).not.toContain("match-new-year");
    p.expenses[0].monthly = 2000;
    expect(ids(p)).toContain("match-new-year");
  });
});
