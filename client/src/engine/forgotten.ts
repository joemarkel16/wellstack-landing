import type { Opportunity } from "./moneyFound";
import { daysBetween, FORGOTTEN_SOURCES } from "./reference";
import type { Profile } from "./types";

/**
 * F7 Forgotten money: unclaimed property held by states, and balances left in old workplace plans.
 *
 * Honesty rules, as for every Money Found item:
 *  - Nothing is counted before an official search shows an amount. A search not yet done is a
 *    "search" (no dollar figure), never an estimate.
 *  - A found amount is one-time money, counted once. It becomes captured when the user marks it
 *    claimed (unclaimed property) or brought into view (an old plan).
 *  - We describe options for an old plan; we never recommend a rollover (REGULATORY_MEMO).
 */

/** Unclaimed property keeps arriving; a search older than this is worth repeating. */
export const RESEARCH_AFTER_DAYS = 365;

export interface ForgottenSearch {
  key: string;
  kind: "state" | "plan";
  /** "CA" or the employer's id. */
  ref: string;
  title: string;
  /** Never searched, or searched long enough ago to repeat. */
  reason: "never" | "stale";
}

export const STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware",
  DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa",
  KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota",
  MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey",
  NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon",
  PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};

const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const valid = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0 && n < 1e8;

/** A found amount's key includes its search date, so a later search of the same state is a new item. */
export const stateKey = (code: string, searchedAt = "") => `F7:state:${code}:${searchedAt}`;
export const planKey = (id: string) => `F7:plan:${id}`;

const settled = (p: Profile, key: string) => p.found.some((e) => e.key === key && e.status !== "identified");

export function forgottenSearches(p: Profile, today: string): ForgottenSearch[] {
  const due = (searchedAt?: string): ForgottenSearch["reason"] | null =>
    !searchedAt ? "never" : daysBetween(searchedAt, today) > RESEARCH_AFTER_DAYS ? "stale" : null;
  const out: ForgottenSearch[] = [];
  for (const s of p.forgotten.places) {
    // A found amount is its own move; searching that state again waits until it's claimed or set aside.
    if (valid(s.found) && !settled(p, stateKey(s.code, s.searchedAt))) continue;
    const reason = due(s.searchedAt);
    if (reason) out.push({ key: `F7:search:${s.code}`, kind: "state", ref: s.code, title: `Search ${STATES[s.code] ?? s.code} for unclaimed money`, reason });
  }
  for (const e of p.forgotten.employers) {
    if (valid(e.found) || e.searchedAt) continue; // an old plan is found once, not on a schedule
    out.push({ key: `F7:search:${e.id}`, kind: "plan", ref: e.id, title: `Look for a retirement plan at ${e.name}`, reason: "never" });
  }
  return out;
}

export function forgottenOpportunities(p: Profile): Opportunity[] {
  const src = FORGOTTEN_SOURCES.value;
  const out: Opportunity[] = [];
  for (const s of p.forgotten.places) {
    if (!valid(s.found)) continue;
    const name = STATES[s.code] ?? s.code;
    out.push({
      key: stateKey(s.code, s.searchedAt),
      code: "F7",
      title: `Claim ${dollars(s.found)} ${name} is holding for you`,
      doneTitle: `Claimed ${dollars(s.found)} from ${name}`,
      amount: Math.round(s.found),
      cadence: "one_time",
      effort: "15 minutes",
      confidence: "high",
      steps: [
        `Open the claim from ${name}'s official unclaimed property search (or ${src.multiStateSearch.replace("https://", "")}).`,
        "Confirm your identity. States usually ask for an ID and proof of an old address.",
        "Claiming is free. Ignore anyone who asks for a fee or a share to get it for you.",
        "Mark it claimed here when the money arrives.",
      ],
      assumptions: [
        `The ${dollars(s.found)} the official search showed you, counted once.`,
        "It was always yours; finding and claiming it is what changed.",
      ],
      guardrail: "Safe",
      status: "identified",
    });
  }
  for (const e of p.forgotten.employers) {
    if (!valid(e.found)) continue;
    out.push({
      key: planKey(e.id),
      code: "F7",
      title: `Bring your ${e.name} retirement savings back into view`,
      doneTitle: `Found your ${e.name} retirement savings`,
      amount: Math.round(e.found),
      cadence: "one_time",
      effort: "1 hour",
      confidence: "high",
      steps: [
        "Call the plan administrator (it's on an old statement or W-2) and confirm the balance is in your name.",
        "Update your address and beneficiary, so statements reach you.",
        "Do it soon: once you've left, a plan can move a small balance out without asking you, into an IRA in your name or as a check.",
        "Your options are usually to leave it, move it to your current plan, or roll it to an IRA. Each has trade-offs on fees and choices; we don't recommend one.",
      ],
      assumptions: [
        `The ${dollars(e.found)} balance the plan confirmed, counted once.`,
        "Counted because you'd lost track of it; it joins your Worth when you bring it into view.",
      ],
      guardrail: "M1 (counsel): no rollover recommendation",
      status: "identified",
    });
  }
  return out.sort((a, b) => b.amount - a.amount);
}
