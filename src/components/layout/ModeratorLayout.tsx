import { AppShell, type NavGroup } from '@/components/layout/AppShell'
import { BankHeader } from '@/components/layout/BankHeader'

const MODERATOR_NAV: NavGroup[] = [
  {
    items: [
      { to: '/moderator', label: 'Басты бет', end: true },
      { to: '/moderator/subjects', label: 'Пәндер' },
      { to: '/moderator/tests', label: 'Тесттер' },
      { to: '/moderator/results', label: 'Нәтижелер' },
      { to: '/moderator/analytics', label: 'Аналитика' },
      { to: '/moderator/students', label: 'Оқушылар' },
      { to: '/moderator/classes', label: 'Сыныптар' },
    ],
  },
]

export function ModeratorLayout() {
  return <AppShell nav={MODERATOR_NAV} roleLabel="Модератор" topSlot={<BankHeader />} />
}
