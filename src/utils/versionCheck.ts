/**
 * Detects a new deploy in a long-open tab by comparing this bundle's build
 * version with /version.json on the server. Costs no Firestore reads.
 */

const CHECK_INTERVAL_MS = 10 * 60_000

let lastCheckAt = Date.now()
let updateAvailable = false

export function isUpdateAvailable(): boolean {
  return updateAvailable
}

/** Fetches /version.json at most once per 10 minutes; no-op in dev (no version.json there). */
export async function checkForNewVersion(): Promise<void> {
  if (import.meta.env.DEV || updateAvailable) return
  if (Date.now() - lastCheckAt < CHECK_INTERVAL_MS) return
  lastCheckAt = Date.now()
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) return
    const { version } = (await res.json()) as { version?: unknown }
    if (typeof version === 'string' && version !== __APP_VERSION__) {
      updateAvailable = true
    }
  } catch {
    // Offline or blocked — try again next time
  }
}
