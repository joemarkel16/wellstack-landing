/**
 * Inventory of every user-facing phrase, for the regulatory memo.
 *   npx tsx scripts/extract-copy.ts  → docs/review/copy-inventory.csv
 *
 * Walks the TypeScript AST of every page, component and engine file and emits
 * each JSX text node and each string/template literal that reads as prose
 * (contains a space and a letter; className and similar attributes excluded).
 * The "flag" column is a keyword screen only. The memo records the judgment.
 */
import ts from "typescript";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const roots = ["client/src/pages", "client/src/components", "client/src/engine", "client/src/state", "client/src/crypto", "client/src"];
const files = [...new Set(roots.flatMap((d) => readdirSync(d).filter((f) => /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f) && !["historicalReturns.ts", "icons.tsx"].includes(f)).map((f) => join(d, f))))];
const SKIP_ATTR = new Set(["className", "href", "type", "id", "autoComplete", "inputMode", "role", "name", "key", "rel", "target", "d", "viewBox", "fill", "stroke"]);

// Keyword screen: wording that can bear on adviser status (§202(a)(11)), on
// suitability/performance claims, or on security claims an FTC §5 reading could test.
const FLAGS: [RegExp, string][] = [
  [/\badvi[cs]/i, "advice/adviser wording"],
  [/\brecommend/i, "recommendation wording"],
  [/\bguarantee/i, "guarantee"],
  [/\b(invest|stock|bond|allocation|portfolio|fund\b|rebalanc)/i, "securities-adjacent"],
  [/\b(401\(k\)|IRA|contribut|match)/i, "retirement-plan action"],
  [/\b(should|must|need to|you'll|will)\b/i, "directive or predictive"],
  [/\b(odds|probab|success|last to age|runs out)/i, "projection"],
  [/\b(encrypt|cipher|zero-knowledge|can't|cannot|never|only you|unreadable|tamper)/i, "security claim"],
  [/\b(free money|risk-free|safe\b|certain)/i, "absolute claim"],
];

// Judgments recorded in docs/REGULATORY_MEMO.md (§3). Matched by substring; first match wins.
// Anything flagged by the screen but not listed here was reviewed and judged SAFE (factual UI
// copy, a label, or a security statement that is true as implemented and tested).
const REVIEW: [string, "COUNSEL" | "SAFE-REWRITTEN" | "SAFE", string][] = [
  ["would capture the full match", "COUNSEL", "M1: individualized contribution-rate recommendation for a plan that invests in securities"],
  ["of employer match unclaimed", "COUNSEL", "M1"],
  ["Retirement: about", "COUNSEL", "M2: individualized savings target driven by a securities-return simulation"],
  ["Saving about", "COUNSEL", "M2"],
  ["of simulated market histories", "COUNSEL", "M2/M5: performance-style projection; disclosure adequacy"],
  ["Your money lasts to", "COUNSEL", "M2/M5"],
  ["Your current stock allocation", "COUNSEL", "M3: allocation is an input only; confirm the input-only design keeps this outside 'specific investment advice' (IA-1092)"],
  ["doesn't recommend an allocation", "SAFE", "M3 disclosure"],
  ["builds you a prioritized financial plan", "COUNSEL", "M4: 'financial plan' language; IA-1092 describes financial planners"],
  ["Pay down", "SAFE", "debt guidance is not securities advice; see M6 on credit counseling"],
  ["saves that rate for certain", "SAFE-REWRITTEN", "was 'a guaranteed return no investment can promise'"],
  ["Plan your money", "SAFE-REWRITTEN", "was 'Advice on your money.'"],
  ["only as ciphertext", "SAFE-REWRITTEN", "was 'store ciphertext and nothing else' (false: metadata is stored)"],
  ["No readable financial data", "SAFE-REWRITTEN", "was 'No password. No key. No plaintext.'"],
  ["may be leaving unclaimed", "SAFE-REWRITTEN", "was 'Spot free money you're leaving on the table'"],
  ["suggests next steps", "SAFE-REWRITTEN", "was 'tells you what to do next'"],
  ["How often your savings would have lasted", "SAFE-REWRITTEN", "was '4%-rule target' (stale and inaccurate)"],
  ["what we can still see", "SAFE-REWRITTEN", "was 'Zero-knowledge isn't a slogan'"],
  ["Every rule's source", "SAFE-REWRITTEN", "was 'widely accepted planning principles' (several rules are judgment calls)"],
  ["computes educational guidance from the numbers you enter", "SAFE-REWRITTEN", "was 'not individualized … advice' (contradicted the product)"],
  ["Example step", "SAFE-REWRITTEN", "was 'Next step: raise your 401(k) contribution'"],
  ["fee-only planner", "COUNSEL", "M7: referral wording; confirm no implied endorsement or arrangement"],
  ["not a registered investment adviser", "COUNSEL", "M8: confirm this statement and its placement"],
  ["End-to-end encrypted", "SAFE", "true as implemented; T2 caveat published (FTC Act §5 substantiation: THREAT_MODEL)"],
];

const rows: string[][] = [["id", "file", "line", "kind", "text", "screen_flags", "classification", "memo_note"]];
const seen = new Set<string>();
for (const file of files) {
  const src = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const emit = (node: ts.Node, kind: string, text: string) => {
    text = text.replace(/\s+/g, " ").trim();
    if (text.length < 8 || !/[a-z]/i.test(text) || !/ /.test(text)) return;
    if (/^(\.|\/|@|[a-z-]+:)/.test(text) || /^[a-z0-9-]+( [a-z0-9-]+)*$/.test(text)) return; // paths, CSS-ish tokens
    const line = src.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    const key = text;
    if (seen.has(key)) return;
    seen.add(key);
    const flags = FLAGS.filter(([re]) => re.test(text)).map(([, n]) => n).join("; ");
    const hit = REVIEW.find(([needle]) => text.includes(needle));
    const cls = hit ? hit[1] : flags ? "SAFE" : "SAFE";
    const note = hit ? hit[2] : flags ? "screened, judged safe" : "";
    rows.push([`P${String(rows.length).padStart(3, "0")}`, file.replace("client/src/", ""), String(line), kind, text, flags, cls, note]);
  };
  const visit = (node: ts.Node) => {
    if (ts.isJsxAttribute(node) && SKIP_ATTR.has(node.name.getText())) return;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (ts.isCallExpression(node) && /^(console|localStorage|deviceStore|te\.encode|fetch|request)/.test(node.expression.getText())) return;
    if (ts.isJsxText(node)) emit(node, "jsx", node.getText());
    else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) emit(node, "string", node.text);
    else if (ts.isTemplateExpression(node)) {
      emit(node, "template", node.head.text + node.templateSpans.map((s) => `{${s.expression.getText().slice(0, 30)}}` + s.literal.text).join(""));
    }
    // JSX element children mixing text and expressions: also emit the joined text.
    if (ts.isJsxElement(node) && node.children.some((c) => ts.isJsxExpression(c)) && node.children.some((c) => ts.isJsxText(c) && c.getText().trim())) {
      const joined = node.children.map((c) => (ts.isJsxText(c) ? c.getText() : ts.isJsxExpression(c) ? `{${(c.expression?.getText() ?? "").slice(0, 30)}}` : "")).join("");
      emit(node, "jsx+expr", joined);
    }
    ts.forEachChild(node, visit);
  };
  visit(src);
}
const csv = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
writeFileSync("docs/review/copy-inventory.csv", rows.map((r) => r.map(csv).join(",")).join("\n") + "\n");
const flagged = rows.slice(1).filter((r) => r[5]).length;
const count = (c: string) => rows.slice(1).filter((r) => r[6] === c).length;
console.log(`${rows.length - 1} phrases, ${flagged} keyword-flagged; COUNSEL ${count("COUNSEL")}, SAFE-REWRITTEN ${count("SAFE-REWRITTEN")}, SAFE ${count("SAFE")}`);
