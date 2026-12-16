/**
 * Defensive JSON access for browser storage.
 * Corrupt or incompatible values are discarded; storage failures never escape.
 */
function isCompatible<T>(value: unknown, fallback: T): boolean {
  if (fallback === null || fallback === undefined) return true;
  if (Array.isArray(fallback)) return Array.isArray(value);
  if (typeof fallback === 'object') return typeof value === 'object' && value !== null && !Array.isArray(value);
  return typeof value === typeof fallback;
}
export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = globalThis.localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (isCompatible(parsed, fallback)) return parsed as T;
    try { globalThis.localStorage.removeItem(key); }
    catch (removeError) { console.warn('Unable to remove incompatible local storage value:', key, removeError); }
    return fallback;
  } catch (error) {
    // Returning fallback is intentional when storage is unavailable or contains invalid JSON.
    try { globalThis.localStorage.removeItem(key); }
    catch (removeError) { console.warn('Unable to remove unreadable local storage value:', key, removeError); }
    console.warn('Unable to read local storage JSON:', key, error);
    return fallback;
  }
}
export function writeJson(key: string, value: unknown): boolean {
  try {
    globalThis.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    // QuotaExceededError and restricted storage are expected browser failure modes.
    console.warn('Unable to write local storage JSON:', key, error);
    return false;
  }
}
