import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { useRefreshOnFocus } from '@/hooks/useRefreshOnFocus'
import { getTestBanks } from '@/services/db'
import { isBankOpen } from '@/utils/testTitle'
import type { TestBank } from '@/types'

const STORAGE_KEY = 'educore_selected_bank'
/** Banks change rarely: re-read at most this often when the user returns to the tab. */
const REFRESH_INTERVAL_MS = 5 * 60_000

/**
 * The user's bank choice plus the newest bank at the moment of choosing.
 * When a newer bank appears, the choice expires and the newest bank is selected.
 */
interface StoredSelection {
  id: string
  latestSeenId: string
}

function readSelection(): StoredSelection | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (
      parsed && typeof parsed === 'object' &&
      typeof (parsed as StoredSelection).id === 'string' &&
      typeof (parsed as StoredSelection).latestSeenId === 'string'
    ) {
      return parsed as StoredSelection
    }
  } catch { /* storage unavailable or corrupted */ }
  return null
}

function writeSelection(selection: StoredSelection) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(selection)) } catch { /* ignore */ }
}

interface BankContextValue {
  banks: TestBank[]
  selectedBankId: string
  selectedBank: TestBank | null
  setSelectedBankId: (id: string) => void
  /** Moderator only: the default bank changed since their last choice (new bank opened or old one closed). */
  switchedTo: TestBank | null
  dismissSwitchNotice: () => void
  /** Re-read banks after creating/editing/deleting one. */
  refetchBanks: () => Promise<void>
  /** True only until the first load; background refreshes don't toggle it. */
  loading: boolean
}

const BankContext = createContext<BankContextValue | null>(null)

export function BankProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  // Students never pick a bank (their class has activeBankId) — skip the reads
  const enabled = !!user && user.role !== 'student'
  const uid = user?.uid

  const [banks, setBanks] = useState<TestBank[] | null>(null)
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const [stored, setStored] = useState<StoredSelection | null>(readSelection)

  // Keep the same array when nothing changed to avoid re-rendering every consumer
  const applyBanks = useCallback((list: TestBank[]) => {
    setBanks((prev) => (prev && JSON.stringify(prev) === JSON.stringify(list) ? prev : list))
  }, [])

  const refetchBanks = useCallback(async () => {
    try {
      applyBanks(await getTestBanks())
    } catch (err) {
      console.error('Failed to load test banks:', err)
    }
  }, [applyBanks])

  // Initial load per signed-in user (also after signing in from the login page)
  useEffect(() => {
    if (!enabled || !uid) return
    let cancelled = false
    getTestBanks()
      .then((list) => {
        if (!cancelled) applyBanks(list)
      })
      .catch((err: unknown) => {
        console.error('Failed to load test banks:', err)
        if (!cancelled) setBanks((prev) => prev ?? [])
      })
      .finally(() => {
        if (!cancelled) setLoadedFor(uid)
      })
    return () => { cancelled = true }
  }, [enabled, uid, applyBanks])

  useRefreshOnFocus(() => void refetchBanks(), REFRESH_INTERVAL_MS, enabled)

  // getTestBanks is ordered by createdAt desc — the first bank is the newest.
  // Moderators default to the newest bank open for editing: a bank the admin
  // prepared in advance (closed) must not silently become their default.
  const list = enabled ? banks ?? [] : []
  const isModerator = user?.role === 'moderator'
  // With nothing open, fall back to the newest so the tests list is still viewable
  const latestId = ((isModerator && list.find(isBankOpen)) || list[0])?.id ?? ''
  const choiceIsValid =
    !!stored && stored.latestSeenId === latestId && list.some((b) => b.id === stored.id)
  const selectedBankId = choiceIsValid ? stored.id : latestId

  // The default moved under a moderator who had a different bank selected — tell them
  const switchedTo =
    isModerator && !!stored && stored.latestSeenId !== latestId && stored.id !== latestId
      ? list.find((b) => b.id === latestId) ?? null
      : null

  const setSelectedBankId = (id: string) => {
    const selection = { id, latestSeenId: latestId }
    setStored(selection)
    writeSelection(selection)
  }

  return (
    <BankContext.Provider
      value={{
        banks: list,
        selectedBankId,
        selectedBank: list.find((b) => b.id === selectedBankId) ?? null,
        setSelectedBankId,
        switchedTo,
        dismissSwitchNotice: () => setSelectedBankId(selectedBankId),
        refetchBanks,
        loading: enabled && loadedFor !== uid,
      }}
    >
      {children}
    </BankContext.Provider>
  )
}

export function useBank() {
  const ctx = useContext(BankContext)
  if (!ctx) throw new Error('useBank must be used within BankProvider')
  return ctx
}
