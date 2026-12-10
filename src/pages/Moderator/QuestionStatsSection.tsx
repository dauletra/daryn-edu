import { useMemo, useState } from 'react'
import { getQuestions } from '@/services/db'
import { useToast } from '@/context/ToastContext'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { MathText } from '@/components/ui/MathText'
import { getScoreVariant } from '@/utils/scoreUtils'
import { questionStats } from '@/utils/testResultInsights'
import type { Question, TestResult } from '@/types'

/**
 * Which questions the class got wrong and which wrong option drew them. Questions are
 * loaded only on demand: one read per question in the test, not on every page open.
 */
export function QuestionStatsSection({ testId, results }: { testId: string; results: TestResult[] }) {
  const { showError } = useToast()
  const [questions, setQuestions] = useState<Question[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)

  const stats = useMemo(() => (questions ? questionStats(results, questions) : []), [questions, results])

  const toggle = async () => {
    if (open) return setOpen(false)
    setOpen(true)
    if (questions) return
    setLoading(true)
    try {
      setQuestions(await getQuestions(testId))
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Сұрақтарды жүктеу қатесі')
      setOpen(false)
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Сұрақтар бойынша</h2>
          <p className="text-sm text-gray-500">Қай сұрақ қиын болды және қандай қате жауап жиі таңдалды</p>
        </div>
        <Button variant="secondary" isLoading={loading} onClick={() => void toggle()} aria-expanded={open}>
          {open ? 'Жасыру' : 'Көрсету'}
        </Button>
      </div>

      {open && questions && (
        stats.length === 0 ? (
          <p className="text-sm text-gray-500 py-4">Талдау үшін аяқталған жауаптар жоқ.</p>
        ) : (
          <ol className="flex flex-col gap-3">
            {stats.map((s) => {
              const maxPick = Math.max(1, ...s.picks)
              return (
                <li key={s.question.id} className="bg-white rounded-xl shadow-sm p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 font-medium text-gray-900 break-words"><MathText text={s.question.text} /></div>
                    <div className="shrink-0 text-right">
                      <Badge variant={getScoreVariant(s.pct)}>{s.pct}%</Badge>
                      <p className="mt-1 text-xs text-gray-500 whitespace-nowrap">{s.correct} / {s.attempts} дұрыс</p>
                    </div>
                  </div>
                  <ul className="mt-3 flex flex-col gap-1.5 text-sm">
                    {s.question.options.map((opt, i) => {
                      const isCorrect = i === s.question.correctIndex
                      const picks = s.picks[i] ?? 0
                      return (
                        <li key={i} className="grid grid-cols-[1.5rem_minmax(0,1fr)_minmax(4rem,8rem)_2rem] items-center gap-2">
                          <span className={isCorrect ? 'font-semibold text-green-700' : 'text-gray-500'}>{String.fromCharCode(65 + i)}</span>
                          <span className={`min-w-0 break-words ${isCorrect ? 'text-green-800' : 'text-gray-700'}`}>
                            <MathText text={opt} />{isCorrect && <span className="ml-1 text-green-700" aria-label="дұрыс жауап">✓</span>}
                          </span>
                          <span className="h-1.5 rounded-full bg-gray-100 overflow-hidden" aria-hidden="true">
                            <span
                              className={`block h-full rounded-full ${isCorrect ? 'bg-green-500' : 'bg-red-400'}`}
                              style={{ width: `${(picks / maxPick) * 100}%` }}
                            />
                          </span>
                          <span className="text-right tabular-nums text-gray-600">{picks}</span>
                        </li>
                      )
                    })}
                  </ul>
                  {s.unanswered > 0 && <p className="mt-2 text-xs text-gray-500">Жауапсыз: {s.unanswered}</p>}
                </li>
              )
            })}
          </ol>
        )
      )}
    </section>
  )
}
