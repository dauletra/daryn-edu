import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import { getUsers, getClasses, getTests } from '@/services/db'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatGrid, StatCard } from '@/components/ui/StatGrid'
import { isActiveClass } from '@/utils/academicYear'

export function AdminDashboard() {
  const { data: moderators, loading: l1 } = useFirestoreQuery(() => getUsers('moderator'))
  const { data: students, loading: l2 } = useFirestoreQuery(() => getUsers('student'))
  const { data: classes, loading: l3 } = useFirestoreQuery(() => getClasses())
  const { data: tests, loading: l4 } = useFirestoreQuery(() => getTests())

  if (l1 || l2 || l3 || l4) return <LoadingSpinner />

  return (
    <div>
      <PageHeader title="Әкімші тақтасы" />
      <StatGrid cols={4}>
        <StatCard label="Модераторлар" value={moderators?.length ?? 0} to="/admin/moderators" tone="blue" />
        <StatCard label="Оқушылар" value={students?.filter((s) => !s.graduated).length ?? 0} to="/admin/students" tone="green" />
        <StatCard label="Сыныптар" value={classes?.filter(isActiveClass).length ?? 0} to="/admin/classes" tone="purple" />
        <StatCard label="Тесттер" value={tests?.length ?? 0} to="/admin/tests" tone="orange" />
      </StatGrid>
    </div>
  )
}
