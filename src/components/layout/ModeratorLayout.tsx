import { AppShell, type NavGroup } from '@/components/layout/AppShell'
import { BankHeader } from '@/components/layout/BankHeader'

// «Басты бет» модератора — это список тестов (/moderator перенаправляет туда), отдельный
// пункт не нужен. Предметы заводят раз в жизни — в свёрнутых настройках внизу.
const MODERATOR_NAV: NavGroup[] = [
  {
    items: [
      { to: '/moderator/tests', label: 'Тесттер' },
      { to: '/moderator/results', label: 'Нәтижелер', aliases: ['/moderator/analytics'] },
      { to: '/moderator/classes', label: 'Сыныптар' },
      { to: '/moderator/students', label: 'Оқушылар' },
    ],
  },
  {
    title: 'Баптаулар',
    collapsible: true,
    items: [{ to: '/moderator/subjects', label: 'Пәндер' }],
  },
]

// Страницы, чьи данные зависят от банка в шапке
const MODERATOR_BANK_PAGES = ['/moderator/tests', '/moderator/results', '/moderator/analytics', '/moderator/classes/:id']

export function ModeratorLayout() {
  return <AppShell nav={MODERATOR_NAV} roleLabel="Модератор" topSlot={<BankHeader showOn={MODERATOR_BANK_PAGES} />} />
}
