/**
 * localStorage for a learner's own drafts, kept apart per account.
 *
 * Signed out, the plain key is used. Signed in, the key carries the user id, and
 * a draft still under the plain key (written as a guest, or before keys were
 * per-account) is moved to the first account that opens it, so it can't show up
 * for the next one.
 */
let owner: string | null = null;

export function setStorageOwner(userId: string | null | undefined): void {
  owner = userId || null;
}

export function getStorageOwner(): string | null {
  return owner;
}

const scoped = (key: string) => (owner ? `${key}::u:${owner}` : key);

export function readDraft(key: string): string | null {
  try {
    const own = localStorage.getItem(scoped(key));
    if (own !== null || !owner) return own;
    const unowned = localStorage.getItem(key);
    if (unowned !== null) {
      localStorage.setItem(scoped(key), unowned);
      localStorage.removeItem(key);
    }
    return unowned;
  } catch {
    return null;
  }
}

/** Throws when storage is full or blocked, like localStorage.setItem. */
export function writeDraft(key: string, value: string): void {
  localStorage.setItem(scoped(key), value);
}

export function removeDraft(key: string): void {
  try {
    localStorage.removeItem(scoped(key));
  } catch {
    /* storage unavailable */
  }
}
