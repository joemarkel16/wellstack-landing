import { useState, type FormEvent } from "react";
import type { Question } from "../engine/moneyFound";
import { spendingFromTransactions } from "../engine/spending";
import { uid, type Benefits, type Profile } from "../engine/types";
import type { Model } from "./model";

const num = (s: string) => {
  const n = Number(s.replace(/[$,%\s]/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

const setBenefits = (patch: Partial<Benefits>) => (p: Profile): Profile => ({ ...p, benefits: { ...p.benefits, ...patch } });

interface Choice {
  label: string;
  apply?: (p: Profile) => Profile;
  /** Shown instead of saving, for "Not sure". */
  hint?: string;
}

/** Questions answered with a tap. Keyed by code, or code:ref. */
const CHOICES: Record<string, Choice[]> = {
  F11: [
    { label: "Yes", apply: setBenefits({ studentLoanMatch: "yes" }) },
    { label: "No", apply: setBenefits({ studentLoanMatch: "no" }) },
    { label: "Not sure", hint: "Search your benefits site for “student loan” or ask HR. It's a newer plan feature, so it may be listed separately from the 401(k)." },
  ],
  "F12:children": [
    { label: "None", apply: setBenefits({ qualifyingChildren: 0 }) },
    { label: "1", apply: setBenefits({ qualifyingChildren: 1 }) },
    { label: "2", apply: setBenefits({ qualifyingChildren: 2 }) },
    { label: "3 or more", apply: setBenefits({ qualifyingChildren: 3 }) },
  ],
  "F12:last_year": [
    { label: "Yes", apply: setBenefits({ eitcLastYear: "yes" }) },
    { label: "No", apply: setBenefits({ eitcLastYear: "no" }) },
    { label: "Not sure", hint: "Look for the “Earned income credit (EIC)” line on last year's Form 1040, or in your tax software's summary." },
  ],
  "F3:income": [
    { label: "Yes, that's yearly", apply: (p) => ({ ...p, income: { ...p.income, monthlyNet: Math.round(p.income.monthlyNet / 12) } }) },
    { label: "No", hint: "Take-home can't be more than pay before tax. Check both numbers in You, Your numbers." },
  ],
  "F1:rate": [
    { label: "Yes, that's right", apply: (p) => ({ ...p, retirement: { ...p.retirement, contributionCheckedPct: p.retirement.contributionPct } }) },
    { label: "No", hint: "Change it in You, Your numbers: it's the percent of each paycheck that goes into the plan." },
  ],
  "F13:first_four": [
    { label: "Yes", apply: setBenefits({ educationFirstFour: true }) },
    { label: "No or not sure", apply: setBenefits({ educationFirstFour: false }) },
  ],
};

/** Questions answered with a number. */
const NUMBERS: Record<string, { label: string; placeholder: string; ok: (n: number) => boolean; apply: (n: number, q: Question) => (p: Profile) => Profile; none?: (p: Profile) => Profile; noneLabel?: string }> = {
  "F1:plan_pay": {
    label: "Pay at the job with the 401(k), $ a year",
    placeholder: "$40,000",
    ok: (n) => n > 0 && n < 1e8,
    apply: (n) => (p) => ({ ...p, retirement: { ...p.retirement, planPayAnnual: n } }),
    none: (p) => ({ ...p, retirement: { ...p.retirement, planPayAnnual: p.income.grossAnnual } }),
    noneLabel: "All of it",
  },
  F2: {
    label: "Interest rate, % APY",
    placeholder: "0.5",
    ok: (n) => n >= 0 && n <= 25,
    apply: (n, q) => (p) => ({ ...p, accounts: p.accounts.map((a) => (a.id === q.ref ? { ...a, apy: n } : a)) }),
  },
  F3: {
    label: "Spending, $ a month",
    placeholder: "$2,400",
    ok: (n) => n > 0 && n < 1e6,
    apply: (n) => (p) => ({ ...p, expenses: [...p.expenses, { id: uid(), name: "Everyday spending", monthly: n, kind: "need" }] }),
  },
  F5: {
    label: "Employer deposit, $ a year",
    placeholder: "$500",
    ok: (n) => n > 0 && n < 1e5,
    apply: (n) => setBenefits({ employerHsaAnnual: n, hsaNoEmployerDeposit: false }),
    none: setBenefits({ hsaNoEmployerDeposit: true }),
  },
  "F13:paid": {
    label: "Tuition and fees paid this year, $",
    placeholder: "$3,000",
    ok: (n) => n > 0 && n < 1e6,
    apply: (n) => setBenefits({ educationPaid: n }),
    none: setBenefits({ educationPaid: 0 }),
  },
  agi: {
    label: "Household income this year, $",
    placeholder: "$85,000",
    ok: (n) => n > 0 && n < 1e8,
    apply: (n) => setBenefits({ agi: n }),
  },
};

/** Answer a Money Found question where it's asked, instead of sending the user to a form. */
export function Answer({ q, m }: { q: Question; m: Model }) {
  const [v, setV] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const { update } = m;
  const n = num(v);
  const key = q.ref ? `${q.code}:${q.ref}` : q.code;
  const id = `ans-${key.replace(":", "-")}`;

  const choices = CHOICES[key];
  if (choices) {
    return (
      <div className="ow-answer" role="group" aria-labelledby={id}>
        <span id={id}>{q.prompt}</span>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {choices.map((c, i) => (
            <button key={c.label} className={`ow-btn sm${i === 0 ? "" : " ghost"}`} onClick={() => (c.apply ? update(c.apply) : setHint(c.hint ?? null))}>
              {c.label}
            </button>
          ))}
        </div>
        {hint && <small className="muted">{hint}</small>}
      </div>
    );
  }

  const spec = NUMBERS[q.ref === "agi" ? "agi" : key];
  if (!spec) return <div className="ow-answer"><span>{q.prompt}</span></div>;
  const ok = spec.ok(n);
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (ok) update(spec.apply(n, q));
  };
  return (
    <form className="ow-answer" onSubmit={save}>
      <label htmlFor={id}>{q.prompt}</label>
      {q.code === "F3" && spendingFromTransactions(m.profile) !== undefined && (
        <button className="ow-btn ghost sm" type="button" style={{ alignSelf: "flex-start" }} onClick={() => update(spec.apply(spendingFromTransactions(m.profile)!, q))}>
          Use ${spendingFromTransactions(m.profile)!.toLocaleString("en-US")} a month, from your transactions
        </button>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <input id={id} className="ow-input" style={{ height: 44, fontSize: 17, minWidth: 0 }} inputMode="decimal" placeholder={spec.placeholder} aria-label={spec.label} value={v} onChange={(e) => setV(e.target.value)} />
        <button className="ow-btn sm" type="submit" disabled={!ok}>Save</button>
        {spec.none && (
          <button className="ow-btn ghost sm" type="button" style={{ whiteSpace: "nowrap", flexShrink: 0 }} onClick={() => update(spec.none!)}>
            {spec.noneLabel ?? "None"}
          </button>
        )}
      </div>
    </form>
  );
}
