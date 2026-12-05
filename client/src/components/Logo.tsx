export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className={`logo ${light ? "light" : ""}`} style={{ fontFamily: '"Instrument Serif", Georgia, serif', fontSize: 28, fontWeight: 400, letterSpacing: "-0.01em" }}>
      owed.
    </span>
  );
}
