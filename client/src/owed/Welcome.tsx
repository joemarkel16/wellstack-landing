const SLIPS = [
  { kind: "Employer match", amount: "$1,860", note: "a year, left on the table", tilt: -4, x: 0 },
  { kind: "Card interest", amount: "$655", note: "a year, at 26.99% APR", tilt: 3, x: -4 },
  { kind: "HSA deposit", amount: "$500", note: "from your employer, unclaimed", tilt: -2, x: 10 },
];

export function Welcome({ onStart, onSignIn }: { onStart: () => void; onSignIn: () => void }) {
  return (
    <div className="ow">
      <main className="ow-frame ow-welcome">
        <span className="serif ow-wordmark">owed.</span>
        <div className="ow-slips" role="img" aria-label="Examples of money found: employer match $1,860 a year, card interest $655 a year, HSA deposit $500">
          {SLIPS.map((s, i) => (
            <div key={s.kind} className="ow-slip" style={{ transform: `translateX(${s.x}px) rotate(${s.tilt}deg)`, animationDelay: `${i * 120}ms` }}>
              <div className="top"><span>{s.kind}</span><span>Found</span></div>
              <span className="serif tab amt">{s.amount}</span>
              <span className="note">{s.note}</span>
            </div>
          ))}
        </div>
        <section style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <h1 className="ow-h1" style={{ fontSize: 52 }}>Get what you're owed.</h1>
          <p className="soft" style={{ fontSize: 17 }}>
            Owed looks across your accounts, from checking to your 401(k) and brokerage, finds money that's already yours, and walks you
            through claiming it, one move a week.
          </p>
          <div className="ow-actions">
            <button className="ow-btn block" onClick={onStart}>Find my money</button>
            <button className="ow-btn ghost block" onClick={onSignIn}>I already have an account</button>
          </div>
          <p className="muted" style={{ fontSize: 13 }}>
            Your numbers are encrypted on your device before they're saved. We hold ciphertext and can't read it, so we can't sell it either.
          </p>
        </section>
      </main>
    </div>
  );
}
