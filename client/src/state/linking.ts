import { api, type LinkView } from "../api";
import { generateSealKey, openSealed, unwrapSealKey, type SealKey } from "../crypto/seal";
import { dropTransactions } from "../engine/spending";
import { dropLink, mergeSync, type SyncPayload } from "../engine/sync";
import type { Profile } from "../engine/types";

/**
 * The device side of account linking (PROTOCOL §12). Holds the unwrapped sealing key for the
 * session only; it is dropped on lock along with the DEK.
 */
export class Linker {
  private key: SealKey | null = null;
  constructor(
    private dek: CryptoKey,
    private update: (fn: (p: Profile) => Profile) => void,
  ) {}

  private async sealKey(): Promise<SealKey> {
    if (this.key) return this.key;
    const { sealKey } = await api.getSealKey();
    if (sealKey) {
      this.key = await unwrapSealKey(this.dek, sealKey.publicKey, sealKey.wrappedPrivateKey);
    } else {
      const made = await generateSealKey(this.dek);
      await api.putSealKey(made.key.publicKey, made.wrappedPrivateKey);
      this.key = made.key;
    }
    return this.key;
  }

  /** Connect an institution with the public token its link flow returned, then pull its data. */
  async connect(publicToken: string): Promise<LinkView> {
    await this.sealKey();
    const { link } = await api.exchange(publicToken);
    await this.pull();
    return link;
  }

  /** Open every waiting sealed blob, merge it into the vault, and delete it from the server. */
  async pull(): Promise<number> {
    const { sealed } = await api.pendingSync();
    if (!sealed.length) return 0;
    const key = await this.sealKey();
    const opened: SyncPayload[] = [];
    for (const s of [...sealed].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
      const payload = await openSealed<SyncPayload>(key, s.blob, s.context);
      // The context binds the blob to its link; the payload must agree with it.
      if (payload.linkId !== s.linkId) throw new Error("Synced data didn't match its link.");
      opened.push(payload);
    }
    this.update((p) => opened.reduce((acc, s) => mergeSync(acc, s), p));
    await Promise.all(sealed.map((s) => api.ackSync(s.id).catch(() => {})));
    return opened.length;
  }

  async refresh(links: LinkView[]): Promise<void> {
    await Promise.all(links.map((l) => api.syncLink(l.id).catch(() => {})));
    await this.pull();
  }

  /**
   * Share transactions for one link, or stop. Turning them on pulls at once; turning them off
   * also forgets, on this device, what they showed.
   */
  async setTransactions(linkId: string, enabled: boolean): Promise<LinkView> {
    const { link } = await api.setTransactions(linkId, enabled);
    if (enabled) await this.pull();
    else this.update((p) => dropTransactions(p, linkId));
    return link;
  }

  async disconnect(linkId: string): Promise<void> {
    await api.unlink(linkId);
    this.update((p) => dropLink(p, linkId));
  }
}
