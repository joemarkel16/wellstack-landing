export const money = (n: number, opts: { cents?: boolean; compact?: boolean } = {}) =>
  Number.isFinite(n)
    ? n.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: opts.cents ? 2 : 0,
        minimumFractionDigits: opts.cents ? 2 : 0,
        notation: opts.compact ? "compact" : "standard",
      })
    : "—";

export const percent = (n: number, digits = 0) => (Number.isFinite(n) ? `${(n * 100).toFixed(digits)}%` : "—");

export function months(n: number) {
  if (!Number.isFinite(n)) return "never";
  const y = Math.floor(n / 12);
  const m = n % 12;
  if (!y) return `${m} mo`;
  return m ? `${y} yr ${m} mo` : `${y} yr`;
}
