/**
 * Per-device state in localStorage. This is the ONLY persistent client storage:
 *  - the Secret Key, if the user chose to remember this device (see docs/THREAT_MODEL.md, T5);
 *  - the highest vault version this device has seen, to detect rollback (T3).
 * No financial data, password or derived key is ever stored here.
 */
const norm = (u: string) => u.trim().toLowerCase();
const skKey = (u: string) => `wellstack.sk.${norm(u)}`;
const hwKey = (u: string) => `wellstack.hw.${norm(u)}`;

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback; // storage disabled (private mode, policy): degrade gracefully
  }
}

export const deviceStore = {
  secretKey: (u: string) => safe(() => localStorage.getItem(skKey(u)), null),
  saveSecretKey: (u: string, sk: string) => safe(() => localStorage.setItem(skKey(u), sk), undefined),
  forgetSecretKey: (u: string) => safe(() => localStorage.removeItem(skKey(u)), undefined),
  hasSecretKey: (u: string) => !!deviceStore.secretKey(u),
  highWater: (u: string) => safe(() => Number(localStorage.getItem(hwKey(u)) ?? 0), 0),
  setHighWater: (u: string, v: number) =>
    safe(() => localStorage.setItem(hwKey(u), String(Math.max(v, deviceStore.highWater(u)))), undefined),
  forget: (u: string) =>
    safe(() => {
      localStorage.removeItem(skKey(u));
      localStorage.removeItem(hwKey(u));
    }, undefined),
};
