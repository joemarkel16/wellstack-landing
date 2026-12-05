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
 * Saver's Credit (F4), tax year 2026. AGI ceilings for the 50%, 20% and 10% rates.
 * The 50% ceilings and the overall ceilings were confirmed across sources; the 20% ceilings
 * come from secondary summaries and must be checked against the 2026 Form 8880 instructions.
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
  source: "IRS Notice 2025-67 (2026 retirement plan limits), via IRS news release and state summaries",
  retrieved: "secondary",
};

/**
 * 2026 standard deduction, used only to cap the (nonrefundable) Saver's Credit at a
 * conservative estimate of federal income tax.
 */
export const STANDARD_DEDUCTION_2026: Dated<Record<FilingStatus, number>> = {
  value: { single: 16100, married_joint: 32200, head_of_household: 24150 },
  asOf: "2025-10-09",
  source: "IRS Rev. Proc. 2025-32 (2026 inflation adjustments)",
  retrieved: "secondary",
};

/** Days between two ISO dates (b − a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 86_400_000);
}

/**
 * Where to search for forgotten money (F7). Official, free services only. The app never links
 * a paid "finder" service: states return unclaimed property free of charge.
 * Not yet re-checked from this environment (the hosts were unreachable); verify before launch.
 */
export const FORGOTTEN_SOURCES: Dated<{
  multiStateSearch: string;
  stateDirectory: string;
  retirementLostAndFound: string;
  cashOutLimit: number;
}> = {
  value: {
    multiStateSearch: "https://www.missingmoney.com",
    stateDirectory: "https://unclaimed.org",
    retirementLostAndFound: "https://lostandfound.dol.gov",
    cashOutLimit: 7000,
  },
  asOf: "2026-12-05",
  source: "NAUPA (missingmoney.com, unclaimed.org); U.S. Department of Labor Retirement Savings Lost and Found; SECURE 2.0 §304 cash-out limit",
  retrieved: "secondary",
};
