import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus'
import { checkForNewVersion, isUpdateAvailable } from '@/utils/versionCheck'

/** A reload here would interrupt a running test. */
const TEST_TAKING_PATH = /^\/student\/tests\/[^/]+\/take\/?$/

/**
 * Root route element. Picks up new deploys in tabs that stay open for days:
 * checks /version.json on navigation and when the user returns to the tab,
 * then reloads on the next navigation — the user is leaving the page anyway.
 */
export function RootLayout() {
  const { pathname } = useLocation()

  useEffect(() => {
    if (isUpdateAvailable() && !TEST_TAKING_PATH.test(pathname)) {
      window.location.reload()
      return
    }
    void checkForNewVersion()
  }, [pathname])

  // checkForNewVersion throttles itself to once per 10 minutes
  useRefreshOnFocus(() => void checkForNewVersion(), 0)

  return <Outlet />
}
