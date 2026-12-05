import { useCallback, useEffect, useState } from "react";
import { api, ApiError, type Institution, type LinkView } from "../api";
import { useSession } from "../state/session";
import { fmt, type Model } from "./model";
import { Back, Ico, Sheet } from "./ui";
import type { Go } from "./OwedApp";

const OFFERS: Record<string, string> = { cash: "Checking & savings", retirement: "Retirement", investment: "Investing", debt: "Cards & loans" };

export function Accounts({ m, go, toast }: { m: Model; go: Go; toast: (t: string) => void }) {
  const { linker } = useSession();
  const [links, setLinks] = useState<LinkView[] | null>(null);
  const [picker, setPicker] = useState<Institution[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLinks((await api.links()).links);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't load your connections.");
      setLinks([]);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const openPicker = async () => {
    setError(null);
    try {
      setPicker((await api.institutions()).institutions);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't load institutions.");
    }
  };

  const connect = async (inst: Institution) => {
    const l = linker();
    if (!l) return;
    setBusy(inst.id);
    try {
      // The sandbox stands in for a provider's own link flow, which would return this token.
      await l.connect(`sandbox-public-${inst.id}`);
      toast(`${inst.name} connected. Balances are sealed to this device.`);
      setPicker(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That connection didn't work.");
    } finally {
      setBusy(null);
    }
  };

  const refresh = async () => {
    const l = linker();
    if (!l || !links) return;
    setBusy("refresh");
    try {
      await l.refresh(links);
      await load();
      toast("Balances refreshed.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Refresh failed.");
    } finally {
      setBusy(null);
    }
  };

  const share = async (link: LinkView, enabled: boolean) => {
    const l = linker();
    if (!l) return;
    setBusy(link.id);
    setError(null);
    try {
      const next = await l.setTransactions(link.id, enabled);
      setLinks((ls) => ls?.map((x) => (x.id === next.id ? next : x)) ?? ls);
      toast(enabled ? `Reading ${link.institution.name} transactions on this device.` : `Stopped. What they showed is gone from your vault.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't change that.");
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async (link: LinkView) => {
    const l = linker();
    if (!l) return;
    if (!window.confirm(`Disconnect ${link.institution.name}? Its accounts leave your vault and we revoke our access.`)) return;
    setBusy(link.id);
    try {
      await l.disconnect(link.id);
      await load();
      toast(`${link.institution.name} disconnected.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't disconnect.");
    } finally {
      setBusy(null);
    }
  };

  const linkedIds = new Set(links?.map((l) => l.institution.id));
  const manual = [...m.profile.accounts, ...m.profile.debts].filter((x) => !x.source?.linkId);
  const countFor = (id: string) => [...m.profile.accounts, ...m.profile.debts].filter((x) => x.source?.linkId === id).length;
  // Transactions are offered where spending happens: cash accounts and cards.
  const spends = (id: string) =>
    m.profile.accounts.some((a) => a.source?.linkId === id && a.type === "cash") || m.profile.debts.some((d) => d.source?.linkId === id && d.kind === "card");

  return (
    <>
      <header className="ow-head">
        <Back onClick={() => go({ name: "worth" })} label="Worth" />
        {links && links.length > 0 && (
          <button className="ow-btn ghost sm" onClick={refresh} disabled={busy === "refresh"}>
            <Ico name="refresh" size={16} /> {busy === "refresh" ? "Refreshing…" : "Refresh"}
          </button>
        )}
      </header>
      <h1 className="ow-h1">All accounts</h1>
      <p className="muted">
        Read-only. We can see balances, never move money. Each update is sealed to a key only your devices hold, so it's stored on our servers as ciphertext.
      </p>
      {error && <p className="ow-notice" role="alert">{error}</p>}

      <section>
        <div className="ow-section-title"><span>Connected</span></div>
        {links === null && <p className="muted">Loading…</p>}
        {links?.length === 0 && <p className="muted" style={{ padding: "8px 0" }}>Nothing connected yet.</p>}
        {links?.map((l) => (
          <div key={l.id} className="ow-link-block">
          <div className="ow-row">
            <span className="l">
              <span>{l.institution.name}</span>
              <small>
                {countFor(l.id)} {countFor(l.id) === 1 ? "account" : "accounts"}
                {l.lastSyncAt ? ` · updated ${new Date(l.lastSyncAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : ""}
              </small>
            </span>
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {l.status === "needs_reconnect" && <span className="ow-badge warn">Reconnect</span>}
              <button className="ow-btn danger sm" onClick={() => disconnect(l)} disabled={busy === l.id}>Disconnect</button>
            </span>
          </div>
          {spends(l.id) && (
            <button className="ow-switch" role="switch" aria-checked={!!l.transactions} disabled={busy === l.id} onClick={() => share(l, !l.transactions)}>
              <span className="track" aria-hidden="true" />
              Find subscriptions and fees in transactions
            </button>
          )}
          </div>
        ))}
        {links?.some((l) => spends(l.id)) && (
          <p className="ow-info" style={{ marginTop: 8 }}>
            Off unless you turn it on. When on, we fetch 120 days of transactions, sealed to this device like your balances. Your device finds recurring charges and bank
            fees and keeps only those; the transactions are discarded. Our server sees them in memory while fetching, as it does balances.
          </p>
        )}
      </section>
      <button className="ow-btn block" onClick={openPicker}><Ico name="plus" /> Connect an account</button>

      <section>
        <div className="ow-section-title"><span>Typed in by you</span></div>
        {manual.map((x) => (
          <div key={x.id} className="ow-row">
            <span className="l"><span>{x.name}</span></span>
            <span className="r tab">{fmt("apr" in x ? -x.balance : x.balance)}</span>
          </div>
        ))}
        <button className="ow-btn ghost block" style={{ marginTop: 12 }} onClick={() => go({ name: "you", panel: "profile" })}>Edit by hand</button>
      </section>

      {picker && (
        <Sheet title="Connect" onClose={() => setPicker(null)}>
          <p className="muted" style={{ fontSize: 14 }}>
            Sandbox institutions with sample data, for trying Owed. Real banks arrive after our security review.
          </p>
          <div className="ow-choices">
            {picker.map((i) => (
              <button key={i.id} className="ow-choice" disabled={!!busy || linkedIds.has(i.id)} onClick={() => connect(i)}>
                <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span>{i.name}</span>
                  <small className="muted">{i.offers.map((o) => OFFERS[o]).join(" · ")}</small>
                </span>
                <span className="muted">{busy === i.id ? "Connecting…" : linkedIds.has(i.id) ? "Connected" : <Ico name="chev" />}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
