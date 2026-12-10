import { useState } from 'react'
import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import { applyClassTestChanges, getTestsByBank } from '@/services/db'
import { useToast } from '@/context/ToastContext'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { formatTestTitle } from '@/utils/testTitle'
import { testAssignmentChoices } from '@/utils/testAssignment'
import { variantGroupKey } from '@/utils/variants'
import type { Class, Test, TestBank } from '@/types'

interface AssignTestModalProps {
  test: Test
  /** The test's bank: gives the academic year whose classes are offered. */
  bank: TestBank
  classes: Class[]
  /** Tests of the bank, if the page has them already (to find the test's other variants). */
  bankTests?: Test[]
  /** Opened right after publishing: say so and offer to assign now. */
  justPublished?: boolean
  onClose: () => void
  onAssigned: () => void
}

/**
 * Assign a test to classes from the test itself: the test's parallel is ticked by default.
 * Mount with `key={test.id}` so the selection starts fresh for every test.
 */
export function AssignTestModal({ test, bank, classes, bankTests, justPublished, onClose, onAssigned }: AssignTestModalProps) {
  const { data: loadedTests, loading } = useFirestoreQuery(
    () => (bankTests ? Promise.resolve(bankTests) : getTestsByBank(test.testBankId)),
    [bankTests, test.testBankId]
  )
  if (loading || !loadedTests) return null
  return (
    <AssignTestModalBody
      test={test} bank={bank} classes={classes} bankTests={loadedTests}
      justPublished={justPublished} onClose={onClose} onAssigned={onAssigned}
    />
  )
}

function AssignTestModalBody({ test, bank, classes, bankTests, justPublished, onClose, onAssigned }: AssignTestModalProps & { bankTests: Test[] }) {
  const { showSuccess, showError } = useToast()
  // Другие варианты этого теста: класс получает только один из них
  const key = variantGroupKey(test)
  const otherVariants = bankTests.filter((t) => t.id !== test.id && variantGroupKey(t) === key)
  const choices = testAssignmentChoices(classes, test, bank.academicYear, otherVariants.map((t) => t.id))
  const variantNo = (id: string) => otherVariants.find((t) => t.id === id)?.variantNumber || 1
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
      // Класс с другим вариантом получает этот вместо него
      await applyClassTestChanges([...selected].map((classId) => ({
        classId,
        addId: test.id,
        removeIds: otherVariants.map((t) => t.id).filter((id) => classes.find((c) => c.id === classId)?.assignedTests?.includes(id)),
      })))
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
                const other = choices.otherVariant.get(cls.id)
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
                    <span className={`min-w-0 text-xs ${isAssigned ? 'text-green-700' : other || otherBank ? 'text-amber-700' : 'text-gray-500'}`}>
                      {isAssigned
                        ? 'Тағайындалған'
                        : other
                          ? `Қазір: ${variantNo(other)}-нұсқа${selected.has(cls.id) ? ' — осы нұсқаға ауыстырылады' : ''}`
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
