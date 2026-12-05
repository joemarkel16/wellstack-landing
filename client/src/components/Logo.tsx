export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className={`logo ${light ? "light" : ""}`}>
      <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="8" className="logo-bg" />
        <rect x="8" y="19" width="16" height="4" rx="2" className="logo-l3" />
        <rect x="8" y="13" width="16" height="4" rx="2" className="logo-l2" />
        <rect x="8" y="7" width="16" height="4" rx="2" className="logo-l1" />
      </svg>
      WellStack
    </span>
  );
}
