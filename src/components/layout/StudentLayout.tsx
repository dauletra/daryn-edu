import { AppShell, type NavGroup } from '@/components/layout/AppShell'
import { PhoneBlockedScreen } from '@/components/layout/PhoneBlockedScreen'
import { TestingProvider, useTesting } from '@/context/TestingContext'
import { useIsPhone } from '@/hooks/useIsPhone'

const STUDENT_NAV: NavGroup[] = [
  {
    items: [
      { to: '/student', label: 'Басты бет', end: true },
      { to: '/student/tests', label: 'Менің тесттерім' },
    ],
  },
]

function StudentShell() {
  const { isTestingActive } = useTesting()
  // Во время теста меню не нужно (навигация заблокирована) — место отдаётся вопросу и инструментам
  return <AppShell nav={STUDENT_NAV} roleLabel="Оқушы" navDisabled={isTestingActive} focusMode={isTestingActive} />
}

export function StudentLayout() {
  // Тесты с телефона запрещены (планшеты разрешены) — проверка клиентская,
  // поэтому тип устройства дополнительно пишется в результат (startTest)
  if (useIsPhone()) return <PhoneBlockedScreen />

  return (
    <TestingProvider>
      <StudentShell />
    </TestingProvider>
  )
}
