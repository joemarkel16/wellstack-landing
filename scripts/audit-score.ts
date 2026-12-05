/**
 * Scores the concierge audit tracker (docs/strategy/concierge-audit-tracker.csv) against the go
 * bars in CONCIERGE_AUDIT.md. Yearly and one-time money are kept apart, as in the app. F8, PRO
 * and Q rows are never counted.
 *
 * Also tallies `questions_asked`: questions separated by ";", each tagged where:, what:, move:
 * or other: (see CONCIERGE_AUDIT.md). The tally decides between a document reader (mostly
 * where:) and a chat feature (mostly what:).
 *
 * And tallies `first_feature`: which of five ideas each participant would use first (one
 * answer per participant, from any of their rows; see CONCIERGE_AUDIT.md).
 *
 *   npx tsx scripts/audit-score.ts docs/strategy/concierge-audit-tracker.csv
 *
 * Only participants with at least one row that has applies = Y or N count; template rows that
 * were never filled in are ignored and reported.
 */
import { readFileSync } from "node:fs";

/** RFC 4180-style: quoted fields may hold commas, quotes ("") and line breaks. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (field += '"'), i++;
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") row.push(field), (field = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field), rows.push(row), (row = []), (field = "");
    } else field += c;
  }
  if (field !== "" || row.length) row.push(field), rows.push(row);
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim() !== ""));
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

const num = (s: string | undefined) => {
  const n = Number((s ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const yes = (s: string | undefined) => /^y/i.test(s ?? "");
const code = (r: Record<string, string>) => (r["opportunity_id"] ?? "").split(/[\s(]/)[0].toUpperCase();
const counted = (r: Record<string, string>) => !["F8", "PRO", "Q", ""].includes(code(r)) && yes(r["applies(Y/N)"]);

export const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export interface Score {
  participants: number;
  skipped: string[];
  medianYearly: number;
  medianOneTime: number;
  shareCapturing: number;
  medianCapturedYearly: number;
  /** Per participant: yearly + one-time money on rows marked found_again_next_year = Y. */
  medianFoundAgain: number;
  /** Rows that applied but have no found_again_next_year answer. */
  foundAgainUnanswered: number;
  wouldPay: { yes: number; answered: number };
  byMove: { code: string; participants: number; yearly: number; oneTime: number }[];
  bars: { name: string; value: string; bar: string; met: boolean | null }[];
  questions: QuestionTally;
  features: FeatureTally;
}

export const FEATURES = ["decoder", "compare", "doit", "assistant", "recap", "none"] as const;
export type Feature = (typeof FEATURES)[number];
export interface FeatureTally {
  counts: Record<Feature, number>;
  /** Participants scored who have no first_feature answer yet. */
  unanswered: string[];
  /** Answers that aren't one of the keys, listed so they can be fixed. */
  unknown: string[];
}

export function tallyFeatures(started: [string, Record<string, string>[]][]): FeatureTally {
  const counts = Object.fromEntries(FEATURES.map((f) => [f, 0])) as Record<Feature, number>;
  const unanswered: string[] = [];
  const unknown: string[] = [];
  for (const [id, rs] of started) {
    const v = rs.map((r) => (r["first_feature"] ?? "").trim().toLowerCase()).find(Boolean);
    if (!v) unanswered.push(id);
    else if ((FEATURES as readonly string[]).includes(v)) counts[v as Feature]++;
    else unknown.push(`${id}: ${v}`);
  }
  return { counts, unanswered, unknown };
}

export const QUESTION_KINDS = ["where", "what", "move", "other"] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];
export interface QuestionTally {
  total: number;
  /** Per kind: how many questions, and how many participants asked at least one. */
  byKind: Record<QuestionKind, { questions: number; participants: number }>;
  /** Questions with no recognised tag, counted as "other" and listed so they can be fixed. */
  untagged: string[];
  /** All "what:" questions, verbatim: the scope of any chat feature. */
  what: string[];
}

/** Splits a questions_asked cell into tagged questions. Untagged ones count as "other". */
export function parseQuestions(cell: string): { kind: QuestionKind; text: string; tagged: boolean }[] {
  return cell
    .split(";")
    .map((q) => q.trim())
    .filter(Boolean)
    .map((q) => {
      const m = /^(where|what|move|other)\s*:\s*(.*)$/i.exec(q);
      return m
        ? { kind: m[1].toLowerCase() as QuestionKind, text: m[2].trim(), tagged: true }
        : { kind: "other" as const, text: q, tagged: false };
    });
}

export function tallyQuestions(started: [string, Record<string, string>[]][]): QuestionTally {
  const byKind = Object.fromEntries(QUESTION_KINDS.map((k) => [k, { questions: 0, participants: 0 }])) as QuestionTally["byKind"];
  const untagged: string[] = [];
  const what: string[] = [];
  let total = 0;
  for (const [id, rs] of started) {
    const asked = new Set<QuestionKind>();
    for (const r of rs)
      for (const q of parseQuestions(r["questions_asked"] ?? "")) {
        total++;
        byKind[q.kind].questions++;
        asked.add(q.kind);
        if (!q.tagged) untagged.push(`${id}: ${q.text}`);
        if (q.kind === "what") what.push(`${id}: ${q.text}`);
      }
    for (const k of asked) byKind[k].participants++;
  }
  return { total, byKind, untagged, what };
}

export function score(rows: Record<string, string>[]): Score {
  const by = new Map<string, Record<string, string>[]>();
  for (const r of rows) {
    const id = r["participant_id"];
    if (!id) continue;
    by.set(id, [...(by.get(id) ?? []), r]);
  }
  const started = [...by].filter(([, rs]) => rs.some((r) => /^[yn]/i.test(r["applies(Y/N)"] ?? "")));
  const skipped = [...by.keys()].filter((id) => !started.some(([s]) => s === id));
  const per = started.map(([id, rs]) => {
    const c = rs.filter(counted);
    const captured = c.filter((r) => yes(r["captured(Y/N)"]));
    const pay = rs.map((r) => r["would_pay_79(Y/N/price)"]).find((v) => v);
    return {
      id,
      yearly: c.reduce((s, r) => s + num(r["identified_usd_per_yr"]), 0),
      oneTime: c.reduce((s, r) => s + num(r["one_time_usd"]), 0),
      capturedAny: captured.length > 0,
      capturedYearly: captured.reduce((s, r) => s + num(r["captured_usd_per_yr"]), 0),
      foundAgain: c
        .filter((r) => yes(r["found_again_next_year(Y/N)"]))
        .reduce((s, r) => s + num(r["identified_usd_per_yr"]) + num(r["one_time_usd"]), 0),
      unanswered: c.filter((r) => !/^[yn]/i.test(r["found_again_next_year(Y/N)"] ?? "")).length,
      pay,
    };
  });
  const moves = new Map<string, { participants: Set<string>; yearly: number; oneTime: number }>();
  for (const [id, rs] of started)
    for (const r of rs.filter(counted)) {
      const m = moves.get(code(r)) ?? { participants: new Set<string>(), yearly: 0, oneTime: 0 };
      m.participants.add(id);
      m.yearly += num(r["identified_usd_per_yr"]);
      m.oneTime += num(r["one_time_usd"]);
      moves.set(code(r), m);
    }
  const answered = per.filter((p) => p.pay);
  const s = {
    participants: per.length,
    skipped,
    medianYearly: median(per.map((p) => p.yearly)),
    medianOneTime: median(per.map((p) => p.oneTime)),
    shareCapturing: per.length ? per.filter((p) => p.capturedAny).length / per.length : 0,
    medianCapturedYearly: median(per.map((p) => p.capturedYearly)),
    medianFoundAgain: median(per.map((p) => p.foundAgain)),
    foundAgainUnanswered: per.reduce((s, p) => s + p.unanswered, 0),
    wouldPay: { yes: answered.filter((p) => yes(p.pay)).length, answered: answered.length },
    byMove: [...moves]
      .map(([c, m]) => ({ code: c, participants: m.participants.size, yearly: m.yearly, oneTime: m.oneTime }))
      .sort((a, b) => b.yearly + b.oneTime - (a.yearly + a.oneTime)),
  };
  const none = per.length === 0;
  const payShare = s.participants ? s.wouldPay.yes / s.participants : 0;
  return {
    ...s,
    questions: tallyQuestions(started),
    features: tallyFeatures(started),
    bars: [
      { name: "Median identified $/yr", value: usd(s.medianYearly), bar: "≥ $300", met: none ? null : s.medianYearly >= 300 },
      { name: "Share capturing ≥ 1 item in 30 days", value: pct(s.shareCapturing), bar: "≥ 50%", met: none ? null : s.shareCapturing >= 0.5 },
      { name: "Median captured $/yr", value: usd(s.medianCapturedYearly), bar: "report", met: null },
      { name: "Median found again next year", value: usd(s.medianFoundAgain), bar: "report; compare with the $79 renewal", met: null },
      { name: "Would pay $79/yr (yes, of all participants)", value: `${s.wouldPay.yes} of ${s.participants} (${pct(payShare)})`, bar: "≥ 30%", met: none ? null : payShare >= 0.3 },
    ],
  };
}

const usd = (v: number) => "$" + Math.round(v).toLocaleString("en-US");
const pct = (v: number) => `${Math.round(v * 100)}%`;

export function format(s: Score): string {
  const mark = (m: boolean | null) => (m === null ? "–" : m ? "met" : "NOT met");
  return [
    `Participants scored: ${s.participants}${s.skipped.length ? ` (not started, ignored: ${s.skipped.join(", ")})` : ""}`,
    "",
    "| Measure | Result | Go bar | |",
    "|---|---|---|---|",
    ...s.bars.map((b) => `| ${b.name} | ${b.value} | ${b.bar} | ${mark(b.met)} |`),
    `| Median one-time identified | ${usd(s.medianOneTime)} | report | – |`,
    ...(s.foundAgainUnanswered ? ["", `found_again_next_year is blank on ${s.foundAgainUnanswered} counted rows: the next-year median is too low until they're answered.`] : []),
    "",
    "| Move | Participants | Yearly | One-time |",
    "|---|---|---|---|",
    ...s.byMove.map((m) => `| ${m.code} | ${m.participants} | ${usd(m.yearly)} | ${usd(m.oneTime)} |`),
    "",
    `Questions asked: ${s.questions.total}`,
    "",
    "| Kind | Questions | Participants |",
    "|---|---|---|",
    ...QUESTION_KINDS.map((k) => `| ${k} | ${s.questions.byKind[k].questions} | ${s.questions.byKind[k].participants} |`),
    ...(s.questions.what.length ? ["", "What-to-do questions (the scope of any chat feature):", ...s.questions.what.map((q) => `- ${q}`)] : []),
    ...(s.questions.untagged.length ? ["", "Untagged (counted as other; tag them):", ...s.questions.untagged.map((q) => `- ${q}`)] : []),
    "",
    "| Would use first | Participants |",
    "|---|---|",
    ...FEATURES.map((f) => `| ${f} | ${s.features.counts[f]} |`),
    ...(s.features.unanswered.length ? ["", `No first_feature answer yet: ${s.features.unanswered.join(", ")}`] : []),
    ...(s.features.unknown.length ? ["", "Unrecognised first_feature (use a key):", ...s.features.unknown.map((q) => `- ${q}`)] : []),
  ].join("\n");
}

if (process.argv[1]?.endsWith("audit-score.ts")) {
  const file = process.argv[2] ?? "docs/strategy/concierge-audit-tracker.csv";
  console.log(format(score(parseCsv(readFileSync(file, "utf8")))));
}
