// Saves public lookups in the browser so the same person is not fetched twice.
// Never used for data read with a person's own token.

export const CACHE_HOURS = 6;
const PREFIX = 'gk1:';

export async function cached(storage, key, load, now = Date.now()) {
  const name = PREFIX + key.toLowerCase();
  try {
    const saved = JSON.parse(storage.getItem(name));
    if (saved && now - saved.at < CACHE_HOURS * 3600 * 1000) return saved.value;
  } catch {
    // Unreadable or blocked storage just means fetching again.
  }
  const value = await load();
  try {
    storage.setItem(name, JSON.stringify({ at: now, value }));
  } catch {
    // Storage full or blocked: the result is still usable.
  }
  return value;
}
