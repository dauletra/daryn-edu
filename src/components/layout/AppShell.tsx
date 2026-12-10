import { useCallback, useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useEscapeKey, useScrollLock } from '@/hooks/useOverlay'
import { IconButton } from '@/components/ui/IconButton'
import { ChevronRightIcon, CloseIcon, LogoutIcon, MenuIcon } from '@/components/ui/icons'

export interface NavItem {
  to: string
  label: string
  /** When true, NavLink uses `end` prop (exact match for index routes). */
  end?: boolean
  /** Другие пути этого раздела (нет в меню) — для заголовка верхней панели. */
  aliases?: string[]
}

export interface NavGroup {
  title?: string
  items: NavItem[]
  /**
   * Rarely used pages (settings): folded under the title by default. Opens on click
   * (remembered) and always while one of its pages is open.
   */
  collapsible?: boolean
}

interface AppShellProps {
  nav: NavGroup[]
  roleLabel: string
  /** Полоса над контентом (например, выбор тест-банка). */
  topSlot?: ReactNode
  /** Блокирует навигацию (ученик во время теста). */
  navDisabled?: boolean
  /** Без меню и верхней панели, контент — на весь экран без отступов (ученик во время теста). */
  focusMode?: boolean
}

const BRAND = 'Daryn Edu'

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center px-3 py-2 pointer-coarse:py-3 rounded-lg text-sm transition-colors ${
    isActive ? 'bg-blue-50 text-blue-700 font-medium' : 'text-gray-700 hover:bg-gray-100'
  }`

const disabledNavClass =
  'flex items-center px-3 py-2 pointer-coarse:py-3 rounded-lg text-sm text-gray-300 cursor-not-allowed select-none'

function isItemActive(item: NavItem, pathname: string) {
  return [item.to, ...(item.aliases ?? [])].some((to) =>
    item.end && to === item.to
      ? pathname === to || pathname === `${to}/`
      : pathname === to || pathname.startsWith(`${to}/`)
  )
}

const navOpenKey = (title: string) => `nav-open:${title}`

function NavGroupSection({ group, navDisabled, onNavigate }: {
  group: NavGroup
  navDisabled?: boolean
  onNavigate?: () => void
}) {
  const { pathname } = useLocation()
  const [manualOpen, setManualOpen] = useState(() => {
    try { return !!group.title && localStorage.getItem(navOpenKey(group.title)) === '1' } catch { return false }
  })
  const hasActive = group.items.some((item) => isItemActive(item, pathname))
  const open = !group.collapsible || manualOpen || hasActive

  const toggle = () => {
    const next = !open
    setManualOpen(next)
    try { localStorage.setItem(navOpenKey(group.title ?? ''), next ? '1' : '0') } catch { /* storage unavailable */ }
  }

  return (
    // Свёрнутая группа (настройки) — внизу меню, под частыми разделами
    <div className={`flex flex-col gap-0.5 ${group.collapsible ? 'mt-auto' : ''}`}>
      {group.title && (group.collapsible ? (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          className="flex items-center gap-1 px-3 pb-1 pointer-coarse:py-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400 hover:text-gray-600 cursor-pointer"
        >
          {group.title}
          <ChevronRightIcon className={`size-3.5 transition-transform ${open ? 'rotate-90' : ''}`} />
        </button>
      ) : (
        <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
          {group.title}
        </p>
      ))}
      {open && group.items.map((item) =>
        navDisabled ? (
          <span key={item.to} className={disabledNavClass} aria-disabled="true">
            {item.label}
          </span>
        ) : (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            // Aliases (other pages of the section) highlight the item too
            className={({ isActive }) => navLinkClass({ isActive: isActive || isItemActive(item, pathname) })}
            onClick={onNavigate}
          >
            {item.label}
          </NavLink>
        ),
      )}
    </div>
  )
}

/** Название текущего раздела для верхней панели — по самому длинному совпадению пути. */
function useSectionTitle(nav: NavGroup[]) {
  const { pathname } = useLocation()
  let best: { label: string; length: number } | undefined
  for (const item of nav.flatMap((g) => g.items)) {
    for (const to of [item.to, ...(item.aliases ?? [])]) {
      const match = item.end && to === item.to
        ? pathname === to || pathname === `${to}/`
        : pathname === to || pathname.startsWith(`${to}/`)
      if (match && (!best || to.length > best.length)) best = { label: item.label, length: to.length }
    }
  }
  return best?.label ?? BRAND
}

interface SidebarProps {
  nav: NavGroup[]
  roleLabel: string
  navDisabled?: boolean
  onNavigate?: () => void
  onClose?: () => void
}

function Sidebar({ nav, roleLabel, navDisabled, onNavigate, onClose }: SidebarProps) {
  const { user, signOut } = useAuth()

  return (
    <>
      <div className="flex items-start gap-2 p-4 border-b border-line">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold text-gray-900">{BRAND}</h2>
          <p className="text-sm text-gray-500 truncate">{user?.name}</p>
          <p className="text-xs text-gray-400">{roleLabel}</p>
        </div>
        {onClose && (
          <IconButton label="Мәзірді жабу" onClick={onClose} className="-mr-2 -mt-1">
            <CloseIcon />
          </IconButton>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto p-3 flex flex-col gap-4">
        {nav.map((group, i) => (
          <NavGroupSection key={group.title ?? i} group={group} navDisabled={navDisabled} onNavigate={onNavigate} />
        ))}
      </nav>

      <div className="p-3 border-t border-line">
        <button
          onClick={signOut}
          className="w-full flex items-center gap-2 px-3 py-2 pointer-coarse:py-3 text-sm text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
        >
          <LogoutIcon className="size-4" />
          Шығу
        </button>
      </div>
    </>
  )
}

/**
 * Общая оболочка для всех ролей.
 * ≥ lg — постоянный сайдбар; < lg — верхняя панель + выдвижное меню.
 */
export function AppShell({ nav, roleLabel, topSlot, navDisabled, focusMode }: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const closeDrawer = useCallback(() => setDrawerOpen(false), [])
  const title = useSectionTitle(nav)

  useEscapeKey(drawerOpen, closeDrawer)
  useScrollLock(drawerOpen)

  return (
    <div className="flex h-dvh bg-canvas pl-safe pr-safe">
      {/* focusMode: та же структура дерева (Outlet не должен перемонтироваться — страница теста
          потеряла бы состояние), меню и верхняя панель просто не рендерятся */}
      {/* Десктоп: постоянный сайдбар */}
      {!focusMode && (
        <aside className="hidden lg:flex w-sidebar shrink-0 flex-col bg-surface border-r border-line">
          <Sidebar nav={nav} roleLabel={roleLabel} navDisabled={navDisabled} />
        </aside>
      )}

      {/* Мобильный/планшет: выдвижное меню */}
      {!focusMode && (
        <div
          className={`lg:hidden fixed inset-0 z-40 ${drawerOpen ? '' : 'pointer-events-none'}`}
          inert={!drawerOpen}
        >
          <div
            className={`absolute inset-0 bg-black/40 transition-opacity duration-200 ${drawerOpen ? 'opacity-100' : 'opacity-0'}`}
            onClick={closeDrawer}
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Мәзір"
            className={`absolute inset-y-0 left-0 w-[min(18rem,85vw)] flex flex-col bg-surface shadow-xl pt-safe pb-safe pl-safe transition-transform duration-200 ease-out ${
              drawerOpen ? 'translate-x-0' : '-translate-x-full'
            }`}
          >
            <Sidebar
              nav={nav}
              roleLabel={roleLabel}
              navDisabled={navDisabled}
              onNavigate={closeDrawer}
              onClose={closeDrawer}
            />
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        {!focusMode && (
          <header className="lg:hidden shrink-0 bg-surface border-b border-line pt-safe">
            <div className="h-topbar flex items-center gap-1 px-2">
              <IconButton label="Мәзірді ашу" onClick={() => setDrawerOpen(true)} aria-expanded={drawerOpen}>
                <MenuIcon />
              </IconButton>
              <span className="min-w-0 truncate font-semibold text-gray-900">{title}</span>
            </div>
          </header>
        )}

        <main className={`flex-1 min-h-0 flex flex-col pb-safe ${focusMode ? 'overflow-hidden pt-safe' : 'overflow-auto'}`}>
          {topSlot}
          {/* focusMode: страница сама раскладывает экран (вопрос + панель инструментов) и сама прокручивается */}
          <div className={focusMode ? 'flex-1 min-h-0 flex flex-col' : 'flex-1 p-4 sm:p-6'}>
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
