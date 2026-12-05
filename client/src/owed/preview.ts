/**
 * Preview features for investor demos. Off by default. Open the app with ?preview=1 to turn
 * them on for this browser, ?preview=0 to turn them off. Stored per device, outside the vault,
 * because it holds no personal data.
 */
const KEY = "owed.preview";

export function previewOn(): boolean {
  try {
    const q = new URLSearchParams(window.location.search).get("preview");
    if (q === "1") localStorage.setItem(KEY, "1");
    if (q === "0") localStorage.removeItem(KEY);
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
