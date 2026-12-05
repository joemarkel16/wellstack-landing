import { useEffect, useState } from "react";
import { Icon } from "../components/icons";
import { Logo } from "../components/Logo";

const CIPHER_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const scramble = (len: number) => Array.from({ length: len }, () => CIPHER_CHARS[Math.floor(Math.random() * 64)]).join("");

function CipherLine({ len }: { len: number }) {
  const [s, setS] = useState(() => scramble(len));
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => setS(scramble(len)), 1400 + Math.random() * 900);
    return () => window.clearInterval(t);
  }, [len]);
  return <code>{s}</code>;
}

export function Landing({ onStart, onSignIn }: { onStart: () => void; onSignIn: () => void }) {
  return (
    <div className="landing">
      <header className="site-nav">
        <Logo />
        <nav>
          <a href="#how">How it works</a>
          <a href="#features">Features</a>
          <a href="#security">Security</a>
          <button className="btn ghost" onClick={onSignIn}>
            Sign in
          </button>
          <button className="btn primary" onClick={onStart}>
            Create your vault
          </button>
        </nav>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">
            <Icon name="lock" size={14} /> End-to-end encrypted financial planning
          </p>
          <h1>
            Plan your money.
            <br />
            <em>Readable only by you.</em>
          </h1>
          <p className="lede">
            WellStack builds you a prioritized financial plan — emergency fund, debt payoff, employer match, retirement — and it does
            it on your device. Your numbers are encrypted before they leave your browser, and our servers hold them only as ciphertext.
          </p>
          <div className="hero-cta">
            <button className="btn primary lg" onClick={onStart}>
              Create your encrypted vault
            </button>
            <a className="btn ghost lg" href="#security">
              See how the encryption works
            </a>
          </div>
          <ul className="trust-row">
            <li>AES-256-GCM</li>
            <li>Password + Secret Key</li>
            <li>End-to-end encrypted</li>
            <li>No bank logins required</li>
          </ul>
        </div>

        <div className="hero-visual" aria-label="Comparison of what you see and what the server stores">
          <div className="pane pane-you">
            <div className="pane-head">
              <Icon name="device" size={16} /> On your device
            </div>
            <dl className="plain-rows">
              <div>
                <dt>Take-home pay</dt>
                <dd>$5,400/mo</dd>
              </div>
              <div>
                <dt>Credit card · 24.9%</dt>
                <dd>$4,800</dd>
              </div>
              <div>
                <dt>401(k) match missed</dt>
                <dd className="flag">$1,760/yr</dd>
              </div>
            </dl>
            <div className="pane-advice">
              <Icon name="flag" size={16} />
              <span>
                <b>Example step:</b> contributing 5% instead of 3% would capture the full match.
              </span>
            </div>
          </div>
          <div className="pane-arrow" aria-hidden="true">
            <span>AES-256-GCM</span>
          </div>
          <div className="pane pane-server">
            <div className="pane-head">
              <Icon name="cloud" size={16} /> What our server stores
            </div>
            <div className="cipher">
              <CipherLine len={38} />
              <CipherLine len={38} />
              <CipherLine len={38} />
              <CipherLine len={24} />
            </div>
            <p className="pane-note">No password. No keys. No readable financial data.</p>
          </div>
        </div>
      </section>

      <section id="how" className="section">
        <h2>How it works</h2>
        <ol className="steps">
          <li>
            <span className="step-num">1</span>
            <h3>Two secrets become your key</h3>
            <p>
              Your browser combines your password (stretched with 600,000 rounds of PBKDF2) with a random Secret Key that stays on
              your devices. Neither ever reaches our server, so a stolen copy of our database can't be used to guess your password.
            </p>
          </li>
          <li>
            <span className="step-num">2</span>
            <h3>Your plan is computed locally</h3>
            <p>
              Enter income, spending, accounts, debts and goals. WellStack's planning engine runs in your browser, so there's no
              server that needs to see your numbers to build your plan.
            </p>
          </li>
          <li>
            <span className="step-num">3</span>
            <h3>Only ciphertext is synced</h3>
            <p>
              Every save is sealed with AES-256-GCM and a fresh nonce. A tampered vault fails its integrity check instead of loading
              silently.
            </p>
          </li>
        </ol>
      </section>

      <section id="features" className="section">
        <h2>A plan, not a dashboard</h2>
        <p className="section-lede">WellStack suggests next steps, in order, with dollar amounts — and shows you the math and its sources.</p>
        <div className="feature-grid">
          {[
            ["trend", "Financial health score", "Five pillars — cash flow, cushion, debt, retirement and match — rolled into one number you can move."],
            ["flag", "Prioritized next steps", "A clear order of operations sized to your actual surplus, so every dollar has a job."],
            ["card", "Debt payoff planner", "Compare avalanche and snowball month by month and see the interest each one saves."],
            ["shield", "Emergency fund target", "A cushion sized to your essentials, income stability and dependents."],
            ["key", "Employer match check", "See how much employer match you may be leaving unclaimed, in dollars per year."],
            ["home", "Retirement odds", "How often your savings would have lasted across 1928–2025 US market history, and what raises the odds."],
          ].map(([icon, title, body]) => (
            <article key={title} className="feature">
              <span className="feature-icon">
                <Icon name={icon} size={20} />
              </span>
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="security" className="section security-section">
        <div>
          <h2>Security you can check</h2>
          <p className="section-lede">
            Here's exactly what happens to your data — and, in the threat model we publish, what we can still see.
          </p>
          <ul className="check-list">
            <li>
              <Icon name="check" /> Keys are derived in your browser and held in memory as non-extractable WebCrypto keys.
            </li>
            <li>
              <Icon name="check" /> The server only receives a one-way verifier, which it hashes again with scrypt. Without your
              Secret Key, that verifier can't be used to test password guesses.
            </li>
            <li>
              <Icon name="check" /> Authentication and encryption keys come from independent HKDF branches.
            </li>
            <li>
              <Icon name="check" /> Ciphertext is padded so even the size of your vault leaks little.
            </li>
            <li>
              <Icon name="check" /> A strict Content-Security-Policy blocks third-party scripts, trackers and frames.
            </li>
            <li>
              <Icon name="check" /> Your vault auto-locks after inactivity and wipes keys from memory.
            </li>
          </ul>
        </div>
        <div className="key-tree" aria-label="Key hierarchy">
          <div className="kt-node kt-root">Your password + Secret Key</div>
          <div className="kt-edge">PBKDF2-SHA256 · 600k, then HKDF with the Secret Key</div>
          <div className="kt-node">Root key (memory only)</div>
          <div className="kt-split">
            <div>
              <div className="kt-edge">HKDF “auth”</div>
              <div className="kt-node kt-server">Login verifier → server (scrypt-hashed)</div>
            </div>
            <div>
              <div className="kt-edge">HKDF “kek”</div>
              <div className="kt-node">Key-encryption key</div>
              <div className="kt-edge">unwraps</div>
              <div className="kt-node">Data key (AES-256-GCM)</div>
              <div className="kt-edge">seals</div>
              <div className="kt-node kt-server">Your vault → server (ciphertext)</div>
            </div>
          </div>
        </div>
      </section>

      <section className="section honest">
        <h2>The honest trade-offs</h2>
        <div className="honest-grid">
          <div>
            <h3>We can't reset your password</h3>
            <p>
              Because we never hold your keys, a forgotten password or lost Secret Key can only be recovered with the recovery key in
              the Emergency Kit you save at sign-up. Without it, your data is unrecoverable — by design.
            </p>
          </div>
          <div>
            <h3>Guidance, not a fiduciary</h3>
            <p>
              WellStack gives educational, rules-based guidance. Every rule's source — or the fact that it's a judgment call — is
              documented. It doesn't recommend investments or allocations. For tax, legal or investment decisions, talk to a licensed
              professional.
            </p>
          </div>
        </div>
      </section>

      <section className="cta-band">
        <h2>Your plan is five minutes away.</h2>
        <button className="btn primary lg" onClick={onStart}>
          Create your encrypted vault
        </button>
      </section>

      <footer className="site-footer">
        <Logo />
        <p>
          WellStack provides educational financial guidance and is not a registered investment adviser. Projections are estimates,
          not guarantees.
        </p>
      </footer>
    </div>
  );
}
