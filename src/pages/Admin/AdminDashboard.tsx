import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import { getDashboardCounts } from '@/services/db'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatGrid, StatCard } from '@/components/ui/StatGrid'

export function AdminDashboard() {
  // Только числа: агрегатные запросы вместо четырёх коллекций целиком (≈6 reads вместо ≈800)
  const { data: counts, loading } = useFirestoreQuery(() => getDashboardCounts())

  if (loading) return <LoadingSpinner />

  return (
    <div>
      <PageHeader title="Әкімші тақтасы" />
      <StatGrid cols={4}>
        <StatCard label="Модераторлар" value={counts?.moderators ?? 0} to="/admin/moderators" tone="blue" />
        <StatCard label="Оқушылар" value={counts?.students ?? 0} to="/admin/students" tone="green" />
        <StatCard label="Сыныптар" value={counts?.classes ?? 0} to="/admin/classes" tone="purple" />
        <StatCard label="Тесттер" value={counts?.tests ?? 0} to="/admin/tests" tone="orange" />
      </StatGrid>
    </div>
  )
}
