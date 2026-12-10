import { useState } from 'react'
import { assignTestToClasses } from '@/services/db'
import { useToast } from '@/context/ToastContext'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { formatTestTitle } from '@/utils/testTitle'
import { testAssignmentChoices } from '@/utils/testAssignment'
import type { Class, Test, TestBank } from '@/types'

interface AssignTestModalProps {
  test: Test
  /** The test's bank: gives the academic year whose classes are offered. */
  bank: TestBank
  classes: Class[]
  /** Opened right after publishing: say so and offer to assign now. */
  justPublished?: boolean
  onClose: () => void
  onAssigned: () => void
}

/**
 * Assign a test to classes from the test itself: the test's parallel is ticked by default.
 * Mount with `key={test.id}` so the selection starts fresh for every test.
 */
export function AssignTestModal({ test, bank, classes, justPublished, onClose, onAssigned }: AssignTestModalProps) {
  const { showSuccess, showError } = useToast()
  const choices = testAssignmentChoices(classes, test, bank.academicYear)
  const [selected, setSelected] = useState<Set<string>>(choices.preselected)
  const parallel = choices.classes.filter((c) => c.classLevel === test.classLevel)
  // Other parallels are rare: hidden until asked for (shown at once if the parallel has no classes)
  const [showAll, setShowAll] = useState(parallel.length === 0)
  const [saving, setSaving] = useState(false)

  const visible = showAll ? choices.classes : parallel

  const toggle = (classId: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(classId)) next.delete(classId)
      else next.add(classId)
      return next
    })
  }

  const handleAssign = async () => {
    if (selected.size === 0) return
    setSaving(true)
    try {
      await assignTestToClasses([...selected], test.id)
      showSuccess(`Тест ${selected.size} сыныпқа тағайындалды`)
      onAssigned()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Тағайындау қатесі')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      isOpen
      onClose={() => !saving && onClose()}
      title="Сыныптарға тағайындау"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving} className="flex-1 sm:flex-none">
            {justPublished ? 'Кейінірек' : 'Болдырмау'}
          </Button>
          <Button
            onClick={() => void handleAssign()}
            isLoading={saving}
            disabled={selected.size === 0}
            className="flex-1 sm:flex-none"
          >
            Тағайындау ({selected.size})
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {justPublished && (
          <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
            Тест жарияланды. Оқушылар оны сыныпқа тағайындалғаннан кейін ғана көреді.
          </p>
        )}
        <p className="text-sm text-gray-600">
          <span className="font-medium text-gray-900">{formatTestTitle(test)}</span>
        </p>

        {choices.classes.length === 0 ? (
          <p className="text-sm text-gray-500">
            {bank.academicYear}–{bank.academicYear + 1} оқу жылының сыныптары жоқ.
          </p>
        ) : (
          <>
            <div className="border border-gray-200 rounded-lg divide-y divide-gray-100">
              {visible.map((cls) => {
                const isAssigned = choices.assigned.has(cls.id)
                // Students see only tests of their class's active bank (getAssignedTests)
                const otherBank = !isAssigned && !!cls.activeBankId && cls.activeBankId !== test.testBankId
                return (
                  <label
                    key={cls.id}
                    className={`flex items-center gap-3 px-4 py-2.5 pointer-coarse:py-3.5 ${isAssigned ? '' : 'cursor-pointer hover:bg-gray-50'}`}
                  >
                    <input
                      type="checkbox"
                      checked={isAssigned || selected.has(cls.id)}
                      disabled={isAssigned || saving}
                      onChange={() => toggle(cls.id)}
                      className="size-4 pointer-coarse:size-5 shrink-0 cursor-pointer disabled:cursor-default"
                    />
                    <span className="font-medium text-gray-900 w-14 shrink-0">{cls.name}</span>
                    <span className={`min-w-0 text-xs ${isAssigned ? 'text-green-700' : otherBank ? 'text-amber-700' : 'text-gray-500'}`}>
                      {isAssigned
                        ? 'Тағайындалған'
                        : otherBank
                          ? 'Сыныптың белсенді банкі басқа: оқушылар банк ауысқанда көреді'
                          : `${cls.studentIds?.length ?? 0} оқушы`}
                    </span>
                  </label>
                )
              })}
            </div>
            {!showAll && choices.classes.length > parallel.length && (
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="self-start py-1 pointer-coarse:py-2 text-sm text-blue-600 hover:text-blue-800 cursor-pointer"
              >
                Басқа сыныптарды көрсету
              </button>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
