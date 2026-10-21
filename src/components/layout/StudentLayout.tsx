import { AppShell, type NavGroup } from '@/components/layout/AppShell'
import { TestingProvider, useTesting } from '@/context/TestingContext'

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
  return <AppShell nav={STUDENT_NAV} roleLabel="Оқушы" navDisabled={isTestingActive} />
}

export function StudentLayout() {
  return (
    <TestingProvider>
      <StudentShell />
    </TestingProvider>
  )
}
