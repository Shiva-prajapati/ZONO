export const ONLINE_HEARTBEAT_TTL_MS = 45_000;

/**
 * Validates whether a database `is_online` boolean is backed by a fresh heartbeat.
 * Automatically expires unexpected disconnects (battery loss, force close, network drop).
 */
export function isDbOnlineFresh(
  isOnline?: boolean | null,
  lastSeenAt?: string | null,
  showOnlineStatus = true
): boolean {
  if (showOnlineStatus === false || !isOnline) return false;
  if (!lastSeenAt) return false;
  const ts = new Date(lastSeenAt).getTime();
  if (!Number.isFinite(ts)) return false;
  return Date.now() - ts <= ONLINE_HEARTBEAT_TTL_MS;
}

/**
 * Normalizes a user search query: strips leading @ symbols, collapses whitespace, lowercases.
 */
export function normalizeSearchInput(raw: string): {
  displayQuery: string;
  term: string;
  handleTerm: string;
} {
  const displayQuery = raw.replace(/\s+/g, ' ').trim();
  const term = displayQuery.replace(/^@+/, '').trim().toLowerCase();
  const handleTerm = term.replace(/\s+/g, '');
  return { displayQuery, term, handleTerm };
}
