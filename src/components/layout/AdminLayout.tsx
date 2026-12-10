import { AppShell, type NavGroup } from '@/components/layout/AppShell'
import { BankHeader } from '@/components/layout/BankHeader'

// По частоте: тоқсан и результаты — каждый день в неделю тестирования; классы и
// ученики — по мере надобности; настройки — раз в год или один раз, поэтому свёрнуты внизу.
const ADMIN_NAV: NavGroup[] = [
  {
    items: [{ to: '/admin', label: 'Басты бет', end: true }],
  },
  {
    title: 'Тестілеу',
    items: [
      { to: '/admin/test-banks', label: 'Тест банктары', aliases: ['/admin/tests'] },
      { to: '/admin/results', label: 'Нәтижелер', aliases: ['/admin/analytics', '/admin/report'] },
    ],
  },
  {
    title: 'Мектеп',
    items: [
      { to: '/admin/classes', label: 'Сыныптар' },
      { to: '/admin/students', label: 'Оқушылар' },
    ],
  },
  {
    title: 'Баптаулар',
    collapsible: true,
    items: [
      { to: '/admin/moderators', label: 'Модераторлар' },
      { to: '/admin/subjects', label: 'Пәндер' },
      { to: '/admin/academic-year', label: 'Оқу жылы' },
      { to: '/admin/ai-settings', label: 'AI баптаулары' },
    ],
  },
]

// Страницы, чьи данные зависят от банка в шапке
const ADMIN_BANK_PAGES = ['/admin', '/admin/results', '/admin/analytics', '/admin/classes/:id']

export function AdminLayout() {
  return <AppShell nav={ADMIN_NAV} roleLabel="Әкімші" topSlot={<BankHeader showOn={ADMIN_BANK_PAGES} />} />
}
