import { Link } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import { getAssignedTests, getResult } from '@/services/db'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useState, useEffect } from 'react'
import { isStudent, type TestResult, type Test } from '@/types'
import { getResultTotal } from '@/utils/scoreUtils'

interface TestWithStatus {
  test: Test
  result: TestResult | null
}

export function StudentTestsPage() {
  const { user } = useAuth()
  // Route guard guarantees role === 'student' here, but narrow explicitly for the type checker.
  const studentClassId = user && isStudent(user) ? user.classId : undefined
  const { data: assigned, loading, error, refetch } = useFirestoreQuery(
    () => studentClassId ? getAssignedTests(studentClassId) : Promise.resolve([]),
    [studentClassId]
  )
  const [testsWithStatus, setTestsWithStatus] = useState<TestWithStatus[]>([])
  const [loadingResults, setLoadingResults] = useState(false)

  useEffect(() => {
    if (!assigned || !user) return
    setLoadingResults(true)
    Promise.all(
      assigned.map(async (test) => {
        const result = await getResult(user.uid, test.id)
        return { test, result }
      })
    )
      .then(setTestsWithStatus)
      .finally(() => setLoadingResults(false))
  }, [assigned, user])

  if (!studentClassId) {
    return (
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900 mb-4">Менің тесттерім</h1>
        <p className="text-gray-500">Сіз сыныпқа тіркелмегенсіз. Әкімшіге хабарласыңыз.</p>
      </div>
    )
  }

  if (loading || loadingResults) return <LoadingSpinner />

  if (error) {
    return (
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900 mb-4">Менің тесттерім</h1>
        <p className="text-red-600 mb-4">Тесттерді жүктеу қатесі: {error}</p>
        <Button onClick={refetch}>Қайта көру</Button>
      </div>
    )
  }

  if (testsWithStatus.length === 0) {
    return (
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900 mb-4">Менің тесттерім</h1>
        <p className="text-gray-500">Тесттер әлі жоқ. Тағайындалуын күтіңіз.</p>
      </div>
    )
  }

  return (
    <div>
      <h1 className="text-xl sm:text-2xl font-bold text-gray-900 mb-6">Менің тесттерім</h1>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {testsWithStatus.map(({ test, result }) => {
          const status = !result
            ? 'not_started'
            : result.status === 'in_progress'
            ? 'in_progress'
            : 'completed'

          return (
            <div key={test.id} className="bg-white rounded-xl shadow-sm p-4">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="font-medium text-gray-900 break-words">{test.title.replace(/ - Вариант \d+$/, '')}</h3>
                  <p className="text-sm text-gray-500 mt-1">
                    {test.subject} &middot; {test.timeLimit} мин &middot; {test.questionCount} сұрақ
                  </p>
                  <div className="mt-2">
                    {status === 'not_started' && <Badge variant="info">Басталмаған</Badge>}
                    {status === 'in_progress' && <Badge variant="warning">Орындалуда</Badge>}
                    {status === 'completed' && (
                      <Badge variant="success">
                        Аяқталды ({result!.score}%)
                      </Badge>
                    )}
                  </div>
                </div>
                <div className="shrink-0">
                  {status === 'not_started' && (
                    <Link to={`/student/tests/${test.id}/take`}>
                      <Button>Бастау</Button>
                    </Link>
                  )}
                  {status === 'in_progress' && (
                    <Link to={`/student/tests/${test.id}/take`} state={{ resume: true }}>
                      <Button variant="secondary">Жалғастыру</Button>
                    </Link>
                  )}
                  {status === 'completed' && (
                    <span className="text-2xl font-bold text-gray-700">
                      {result!.correctCount}/{getResultTotal(result!)}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
