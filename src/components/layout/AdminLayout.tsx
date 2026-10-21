import { AppShell, type NavGroup } from '@/components/layout/AppShell'
import { BankHeader } from '@/components/layout/BankHeader'

const ADMIN_NAV: NavGroup[] = [
  {
    items: [{ to: '/admin', label: 'Басты бет', end: true }],
  },
  {
    title: 'Басқару',
    items: [
      { to: '/admin/moderators', label: 'Модераторлар' },
      { to: '/admin/classes', label: 'Сыныптар' },
      { to: '/admin/students', label: 'Оқушылар' },
      { to: '/admin/subjects', label: 'Пәндер' },
    ],
  },
  {
    title: 'Тестілеу',
    items: [
      { to: '/admin/test-banks', label: 'Тест банктары', aliases: ['/admin/tests'] },
      { to: '/admin/results', label: 'Нәтижелер' },
      { to: '/admin/analytics', label: 'Аналитика' },
      { to: '/admin/report', label: 'Анықтама' },
    ],
  },
  {
    title: 'Жүйе',
    items: [
      { to: '/admin/academic-year', label: 'Оқу жылы' },
      { to: '/admin/ai-settings', label: 'AI баптаулары' },
    ],
  },
]

export function AdminLayout() {
  return <AppShell nav={ADMIN_NAV} roleLabel="Әкімші" topSlot={<BankHeader />} />
}
