/**
 * After a deploy, an open tab may request hashed chunks that no longer exist.
 * We reload to pick up the new index.html — at most once per minute, so a new
 * deploy later in the same tab reloads again, while a genuinely broken page
 * can't fall into a reload loop.
 */

const LAST_RELOAD_KEY = 'chunk-reload-at'
const MIN_RELOAD_INTERVAL_MS = 60_000

export function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const msg = error.message || ''
  return (
    error.name === 'ChunkLoadError' ||
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module')
  )
}

/** True if no automatic reload happened within the last minute. */
export function canAutoReload(): boolean {
  try {
    const last = Number(sessionStorage.getItem(LAST_RELOAD_KEY)) || 0
    return Date.now() - last >= MIN_RELOAD_INTERVAL_MS
  } catch {
    return false
  }
}

export function autoReload(): void {
  try { sessionStorage.setItem(LAST_RELOAD_KEY, String(Date.now())) } catch { /* ignore */ }
  window.location.reload()
}
