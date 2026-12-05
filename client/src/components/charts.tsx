import { useRef, useState } from "react";

/**
 * Small dependency-free SVG charts. Colors come from CSS custom properties
 * (--series-n) so they stay in one place; text always uses text inks.
 */

export interface LineSeries {
  key: string;
  label: string;
  color: string;
  values: number[];
  dashed?: boolean;
}

/** A "nice" tick step (1, 2, 2.5 or 5 × 10^k) giving about four intervals up to `max`. */
function niceStep(max: number) {
  if (max <= 0) return 1;
  const raw = max / 4;
  const exp = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / exp;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * exp;
}

export function LineChart({
  x,
  series,
  formatX,
  formatY,
  formatValue = formatY,
  endLabels = true,
  height = 260,
  ariaLabel,
}: {
  x: number[];
  series: LineSeries[];
  formatX: (v: number) => string;
  formatY: (v: number) => string;
  /** Precise format for tooltips (axis labels may be compact). */
  formatValue?: (v: number) => string;
  /** Label each line at its right end (skip when lines converge, e.g. all reaching zero). */
  endLabels?: boolean;
  height?: number;
  ariaLabel: string;
}) {
  const W = 720;
  const H = height;
  const pad = { l: 64, r: endLabels ? 110 : 24, t: 16, b: 32 };
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const n = x.length;
  if (n < 2) return <p className="muted">Not enough data to chart yet.</p>;

  const step = niceStep(Math.max(...series.flatMap((s) => s.values.filter(Number.isFinite))));
  const dataMax = Math.max(...series.flatMap((s) => s.values.filter(Number.isFinite)));
  const yMax = Math.max(step, Math.ceil(dataMax / step) * step);
  const sx = (i: number) => pad.l + (i / (n - 1)) * (W - pad.l - pad.r);
  const sy = (v: number) => pad.t + (1 - v / yMax) * (H - pad.t - pad.b);
  const ticks = Array.from({ length: Math.round(yMax / step) + 1 }, (_, i) => i * step);
  const xTicks = Array.from(new Set([0, Math.round((n - 1) / 4), Math.round((n - 1) / 2), Math.round((3 * (n - 1)) / 4), n - 1]));

  const onMove = (e: React.PointerEvent) => {
    const rect = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const i = Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  // Direct end labels: series that end at the same point share one label, the
  // rest are nudged 16px apart and kept inside the plot area.
  const ends: { key: string; label: string; y: number }[] = [];
  for (const s of [...series].sort((a, b) => sy(a.values[n - 1]) - sy(b.values[n - 1]))) {
    const y = sy(s.values[n - 1]);
    const same = ends.find((e) => Math.abs(e.y - y) < 1);
    if (same) same.label += " · " + s.label;
    else ends.push({ key: s.key, label: s.label, y });
  }
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 16) ends[i].y = ends[i - 1].y + 16;
  const overflow = ends.length ? ends[ends.length - 1].y - (H - pad.b - 6) : 0;
  if (overflow > 0) ends.forEach((e) => (e.y -= overflow));

  return (
    <figure className="chart">
      {series.length > 1 && (
        <figcaption className="legend">
          {series.map((s) => (
            <span key={s.key} className="legend-item">
              <span className={`swatch ${s.dashed ? "dashed" : ""}`} style={{ background: s.color, borderColor: s.color }} />
              {s.label}
            </span>
          ))}
        </figcaption>
      )}
      <div className="chart-plot">
        <svg
          ref={ref}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={ariaLabel}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line className="grid" x1={pad.l} x2={W - pad.r} y1={sy(t)} y2={sy(t)} />
              <text className="axis" x={pad.l - 10} y={sy(t)} textAnchor="end" dominantBaseline="middle">
                {formatY(t)}
              </text>
            </g>
          ))}
          {xTicks.map((i) => (
            <text key={i} className="axis" x={sx(i)} y={H - 8} textAnchor="middle">
              {formatX(x[i])}
            </text>
          ))}
          {series.map((s) => (
            <path
              key={s.key}
              d={s.values.map((v, i) => `${i ? "L" : "M"}${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join("")}
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              strokeDasharray={s.dashed ? "6 5" : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {endLabels && ends.map((e) => (
            <text key={e.key} className="end-label" x={W - pad.r + 8} y={e.y} dominantBaseline="middle">
              {e.label}
            </text>
          ))}
          {hover !== null && (
            <g>
              <line className="crosshair" x1={sx(hover)} x2={sx(hover)} y1={pad.t} y2={H - pad.b} />
              {series.map((s) => (
                <circle key={s.key} cx={sx(hover)} cy={sy(s.values[hover])} r={4.5} fill={s.color} className="hover-dot" />
              ))}
            </g>
          )}
          <rect x={pad.l} y={pad.t} width={W - pad.l - pad.r} height={H - pad.t - pad.b} fill="transparent" />
        </svg>
        {hover !== null && (
          <div className="tooltip" style={{ left: `${(sx(hover) / W) * 100}%` }} role="status">
            <strong>{formatX(x[hover])}</strong>
            {series.map((s) => (
              <span key={s.key} className="tooltip-row">
                <span className="swatch" style={{ background: s.color }} />
                {s.label}
                <b>{formatValue(s.values[hover])}</b>
              </span>
            ))}
          </div>
        )}
      </div>
    </figure>
  );
}

export interface Segment {
  key: string;
  label: string;
  value: number;
  color: string;
}

/** A single 100% bar showing how money is allocated, with a legend that carries values. */
export function AllocationBar({ segments, total, format }: { segments: Segment[]; total: number; format: (n: number) => string }) {
  const [hover, setHover] = useState<string | null>(null);
  const visible = segments.filter((s) => s.value > 0);
  const sum = Math.max(total, visible.reduce((a, s) => a + s.value, 0));
  return (
    <figure className="chart allocation">
      <div className="alloc-bar" role="img" aria-label={visible.map((s) => `${s.label} ${format(s.value)}`).join(", ")}>
        {visible.map((s) => (
          <div
            key={s.key}
            className={`alloc-seg ${hover && hover !== s.key ? "dim" : ""}`}
            style={{ flexGrow: s.value / sum, background: s.color }}
            onPointerEnter={() => setHover(s.key)}
            onPointerLeave={() => setHover(null)}
          >
            {hover === s.key && (
              <span className="tooltip inline" role="status">
                <strong>{s.label}</strong> {format(s.value)} · {Math.round((s.value / sum) * 100)}%
              </span>
            )}
          </div>
        ))}
      </div>
      <figcaption className="legend legend-values">
        {segments.map((s) => (
          <span key={s.key} className="legend-item" onPointerEnter={() => setHover(s.key)} onPointerLeave={() => setHover(null)}>
            <span className="swatch" style={{ background: s.color }} />
            <span>{s.label}</span>
            <b>{format(s.value)}</b>
            <span className="muted">{sum > 0 ? Math.round((s.value / sum) * 100) : 0}%</span>
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

/** Thin progress meter for goals and the emergency fund. */
export function Meter({ value, label }: { value: number; label: string }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} aria-label={label}>
      <div className="meter-fill" style={{ width: `${v * 100}%` }} />
    </div>
  );
}

/** Ring gauge for the composite health score. */
export function ScoreRing({ score }: { score: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const tone = score >= 75 ? "good" : score >= 50 ? "warn" : "bad";
  return (
    <div className={`score-ring ${tone}`}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r={r} className="ring-track" />
        <circle cx="60" cy="60" r={r} className="ring-value" strokeDasharray={`${(score / 100) * c} ${c}`} transform="rotate(-90 60 60)" />
      </svg>
      <div className="score-text">
        <span className="score-num">{score}</span>
        <span className="score-of">/ 100</span>
      </div>
    </div>
  );
}
