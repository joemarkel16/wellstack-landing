/**
 * Dated reference figures for Money Found. Every value that changes over time lives here with
 * its source and the date it was taken, never inline in a rule (PRODUCT_SPEC §2).
 *
 * `retrieved` says how the figure was obtained:
 *  - "primary": read from the official source
 *  - "secondary": taken from a summary of the official source; verify before launch
 */

export interface Dated<T> {
  value: T;
  asOf: string; // YYYY-MM-DD
  source: string;
  retrieved: "primary" | "secondary";
}

/**
 * Benchmark for idle cash (F2): the 3-month Treasury bill yield. Public, and names no product.
 * Refresh at least monthly; the engine warns when it is older than BENCHMARK_MAX_AGE_DAYS.
 */
export const TBILL_3M: Dated<number> = {
  value: 4.2,
  asOf: "2026-11-06",
  source: "FRED series WGS3MO (weekly 3-month constant-maturity yield), week of 2026-11-06",
  retrieved: "secondary",
};
export const BENCHMARK_MAX_AGE_DAYS = 45;

export type FilingStatus = "single" | "married_joint" | "head_of_household";

/**
 * Saver's Credit (F4), tax year 2026. AGI ceilings for the 50%, 20% and 10% rates, checked
 * against the text of Notice 2025-67. The $2,000 contribution cap is statutory (IRC §25B(a)).
 * From tax year 2027 the credit is replaced by the Saver's Match (SECURE 2.0 §103), which
 * works differently: this table must not be extended to 2027.
 */
export const SAVERS_CREDIT_2026: Dated<{
  taxYear: number;
  maxContributionPerPerson: number;
  bands: Record<FilingStatus, { rate: number; agiUpTo: number }[]>;
}> = {
  value: {
    taxYear: 2026,
    maxContributionPerPerson: 2000,
    bands: {
      single: [
        { rate: 0.5, agiUpTo: 24250 },
        { rate: 0.2, agiUpTo: 26250 },
        { rate: 0.1, agiUpTo: 40250 },
      ],
      head_of_household: [
        { rate: 0.5, agiUpTo: 36375 },
        { rate: 0.2, agiUpTo: 39375 },
        { rate: 0.1, agiUpTo: 60375 },
      ],
      married_joint: [
        { rate: 0.5, agiUpTo: 48500 },
        { rate: 0.2, agiUpTo: 52500 },
        { rate: 0.1, agiUpTo: 80500 },
      ],
    },
  },
  asOf: "2025-11-13",
  source: "IRS Notice 2025-67 (2026 retirement plan limits), §25B AGI limits; read 2026-12-05",
  retrieved: "primary",
};

/**
 * 2026 standard deduction, used only to cap the (nonrefundable) Saver's Credit at a
 * conservative estimate of federal income tax.
 */
export const STANDARD_DEDUCTION_2026: Dated<Record<FilingStatus, number>> = {
  value: { single: 16100, married_joint: 32200, head_of_household: 24150 },
  asOf: "2025-10-09",
  source: "IRS Rev. Proc. 2025-32 §4.14 (2026 standard deduction); read 2026-12-05",
  retrieved: "primary",
};

export type QualifyingChildren = 0 | 1 | 2 | 3;

/**
 * Earned Income Tax Credit (F12), tax year 2026. The dollar amounts are from Rev. Proc. 2025-32
 * §4.06. The phase-in and phase-out rates are statutory (IRC §32(b)(1)); a test checks that
 * they reproduce the published maximums and end points. Index 3 means three or more children.
 * Age rule for filers without a qualifying child: at least 25 and under 65 (irs.gov, "Who
 * qualifies for the EITC", read 2026-12-05).
 */
export const EITC_2026: Dated<{
  taxYear: number;
  earnedIncomeAmount: Record<QualifyingChildren, number>;
  maxCredit: Record<QualifyingChildren, number>;
  phaseInRate: Record<QualifyingChildren, number>;
  phaseOutRate: Record<QualifyingChildren, number>;
  phaseOutStart: { married_joint: Record<QualifyingChildren, number>; other: Record<QualifyingChildren, number> };
  phaseOutEnd: { married_joint: Record<QualifyingChildren, number>; other: Record<QualifyingChildren, number> };
  investmentIncomeLimit: number;
  noChildAge: { min: number; maxExclusive: number };
}> = {
  value: {
    taxYear: 2026,
    earnedIncomeAmount: { 0: 8680, 1: 13020, 2: 18290, 3: 18290 },
    maxCredit: { 0: 664, 1: 4427, 2: 7316, 3: 8231 },
    phaseInRate: { 0: 0.0765, 1: 0.34, 2: 0.4, 3: 0.45 },
    phaseOutRate: { 0: 0.0765, 1: 0.1598, 2: 0.2106, 3: 0.2106 },
    phaseOutStart: {
      married_joint: { 0: 18140, 1: 31160, 2: 31160, 3: 31160 },
      other: { 0: 10860, 1: 23890, 2: 23890, 3: 23890 },
    },
    phaseOutEnd: {
      married_joint: { 0: 26820, 1: 58863, 2: 65899, 3: 70244 },
      other: { 0: 19540, 1: 51593, 2: 58629, 3: 62974 },
    },
    investmentIncomeLimit: 12200,
    noChildAge: { min: 25, maxExclusive: 65 },
  },
  asOf: "2025-10-09",
  source: "IRS Rev. Proc. 2025-32 §4.06 (2026 earned income credit); rates from IRC §32(b); read 2026-12-05",
  retrieved: "primary",
};

/**
 * Education credits (F13). These amounts are set in the statute and not indexed for inflation.
 * Checked against irs.gov "Compare education credits" and Publication 970 (2025), read
 * 2026-12-05. Both credits phase out between the same income limits.
 */
export const EDUCATION_CREDITS: Dated<{
  aotc: { fullOn: number; quarterOn: number; refundableShare: number; maxPerStudent: number };
  llc: { rate: number; expenseCap: number };
  phaseOut: Record<FilingStatus, { from: number; to: number }>;
}> = {
  value: {
    // 100% of the first $2,000 and 25% of the next $2,000 per eligible student; 40% refundable.
    aotc: { fullOn: 2000, quarterOn: 2000, refundableShare: 0.4, maxPerStudent: 2500 },
    // 20% of the first $10,000 of expenses per return; non-refundable.
    llc: { rate: 0.2, expenseCap: 10000 },
    phaseOut: {
      single: { from: 80000, to: 90000 },
      head_of_household: { from: 80000, to: 90000 },
      married_joint: { from: 160000, to: 180000 },
    },
  },
  asOf: "2026-12-05",
  source: "IRC §25A; irs.gov Compare education credits; IRS Publication 970 (2025)",
  retrieved: "primary",
};

/**
 * Due date for 2026 individual returns: April 15 (IRC §6072(a)), moved only if it falls on a
 * weekend or a DC holiday. April 15, 2027 is a Thursday and Emancipation Day is Friday April 16,
 * so it doesn't move. IRA and HSA contributions for 2026 can be made until this date.
 */
export const FILING_DEADLINE_2026: Dated<string> = {
  value: "2027-04-15",
  asOf: "2026-12-05",
  source: "IRC §6072(a); calendar check for 2027",
  retrieved: "primary",
};

/** 2026 limit on a person's own 401(k)/403(b) contributions, across all employers (IRC §402(g)). */
export const DEFERRAL_LIMIT_2026: Dated<number> = {
  value: 24500,
  asOf: "2025-11-13",
  source: "IRS Notice 2025-67, §402(g)(1) limit",
  retrieved: "primary",
};

/** The IRS's own withholding check, which runs in the browser and saves nothing. */
export const WITHHOLDING_ESTIMATOR = "https://www.irs.gov/individuals/tax-withholding-estimator";

/** Days between two ISO dates (b − a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86_400_000);
}

/**
 * Where to search for forgotten money (F7). Official, free services only. The app never links
 * a paid "finder" service: states return unclaimed property free of charge.
 * Checked 2026-12-05: lostandfound.dol.gov is the Department of Labor's Retirement Savings Lost
 * and Found; unclaimed.org is NAUPA's site and links each state's program. missingmoney.com
 * refuses automated requests, so it still needs a check in a browser.
 * No cash-out dollar limit is quoted: irs.gov still says $5,000 where SECURE 2.0 §304 says
 * $7,000, so the app says "a small balance" instead of picking one.
 */
export const FORGOTTEN_SOURCES: Dated<{
  multiStateSearch: string;
  stateDirectory: string;
  retirementLostAndFound: string;
}> = {
  value: {
    multiStateSearch: "https://www.missingmoney.com",
    stateDirectory: "https://unclaimed.org",
    retirementLostAndFound: "https://lostandfound.dol.gov",
  },
  asOf: "2026-12-05",
  source: "missingmoney.com (NAUPA's multi-state search; not checkable automatically, verify in a browser)",
  retrieved: "secondary",
};
