import { useMemo, useState } from 'react'
import { applyClassTestChanges } from '@/services/db'
import { useToast } from '@/context/ToastContext'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { classesForBank } from '@/utils/academicYear'
import { autoDistribute, classVariant, variantChanges, type VariantGroup } from '@/utils/variants'
import type { Class, Test, TestBank } from '@/types'

const LANG_LABEL: Record<string, string> = { ru: ' (рус)', en: ' (eng)' }

interface VariantDistributionModalProps {
  group: VariantGroup<Test>
  bank: TestBank
  classes: Class[]
  onClose: () => void
  onSaved: () => void
}

/**
 * Which class of the parallel takes which variant of one subject, on one screen:
 * rows are classes, columns are variants. "Автоматты бөлу" hands variants out in turn.
 */
export function VariantDistributionModal({ group, bank, classes, onClose, onSaved }: VariantDistributionModalProps) {
  const { showSuccess, showError } = useToast()
  const rows = useMemo(
    () => classesForBank(classes, bank.academicYear).filter((c) => c.classLevel === group.classLevel),
    [classes, bank.academicYear, group.classLevel]
  )
  const [wanted, setWanted] = useState<Map<string, string | null>>(
    () => new Map(rows.map((c) => [c.id, classVariant(c, group)]))
  )
  const [saving, setSaving] = useState(false)
  const changes = useMemo(() => variantChanges(rows, group, wanted), [rows, group, wanted])

  const set = (classId: string, testId: string | null) => setWanted((prev) => new Map(prev).set(classId, testId))

  const handleSave = async () => {
    setSaving(true)
    try {
      await applyClassTestChanges(changes)
      showSuccess(`Нұсқалар бөлінді: ${changes.length} сынып өзгерді`)
      onSaved()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Сақтау қатесі')
    } finally {
      setSaving(false)
    }
  }

  const title = `${group.subject}${LANG_LABEL[group.language] ?? ''} · ${group.classLevel} сынып`
  const hasPublished = group.variants.some((v) => v.published)

  return (
    <Modal
      isOpen
      onClose={() => !saving && onClose()}
      title="Нұсқаларды сыныптарға бөлу"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving} className="flex-1 sm:flex-none">Болдырмау</Button>
          <Button onClick={() => void handleSave()} isLoading={saving} disabled={changes.length === 0} className="flex-1 sm:flex-none">
            Сақтау{changes.length > 0 ? ` (${changes.length})` : ''}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-gray-900">{title}</p>
          <Button
            variant="secondary"
            className="text-xs"
            disabled={saving || !hasPublished || rows.length === 0}
            onClick={() => setWanted(autoDistribute(rows.map((c) => c.id), group.variants))}
          >
            Автоматты бөлу
          </Button>
        </div>
        <p className="text-xs text-gray-500">
          Әр сыныпқа бір нұсқа. «Автоматты бөлу» нұсқаларды кезекпен береді (1, 2, 3, 1…), сонда көршілес сыныптар әртүрлі нұсқа алады.
        </p>

        {rows.length === 0 ? (
          <p className="text-sm text-gray-500 py-2">{group.classLevel} сынып параллелінде ағымдағы сыныптар жоқ.</p>
        ) : (
          <div className="overflow-x-auto border border-gray-200 rounded-lg">
            <table className="w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="sticky left-0 z-10 bg-gray-50 text-left px-3 py-2 font-medium text-gray-500">Сынып</th>
                  {group.variants.map((v) => (
                    <th key={v.id} className="px-3 py-2 font-medium text-gray-700 text-center whitespace-nowrap">
                      {v.variantNumber || 1}-нұсқа
                      {!v.published && <span className="block text-[11px] font-normal text-amber-700">жоба</span>}
                    </th>
                  ))}
                  <th className="px-3 py-2 font-medium text-gray-400 text-center whitespace-nowrap">Жоқ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((cls) => {
                  const value = wanted.get(cls.id) ?? null
                  const changed = value !== classVariant(cls, group)
                  return (
                    <tr key={cls.id} className={changed ? 'bg-blue-50/60' : ''}>
                      <td className={`sticky left-0 z-10 px-3 py-2 whitespace-nowrap ${changed ? 'bg-blue-50' : 'bg-white'}`}>
                        <span className="font-medium text-gray-900">{cls.name}</span>
                        {cls.activeBankId && cls.activeBankId !== bank.id && (
                          <span className="ml-2 text-[11px] text-amber-700" title="Оқушылар тесттерді банк ауысқанда көреді">басқа банк</span>
                        )}
                      </td>
                      {group.variants.map((v) => (
                        <td key={v.id} className="px-3 py-2 text-center">
                          <input
                            type="radio"
                            name={`dist-${cls.id}`}
                            aria-label={`${cls.name}: ${v.variantNumber || 1}-нұсқа`}
                            checked={value === v.id}
                            disabled={saving || !v.published}
                            onChange={() => set(cls.id, v.id)}
                            className="size-4 pointer-coarse:size-5 cursor-pointer disabled:cursor-not-allowed"
                          />
                        </td>
                      ))}
                      <td className="px-3 py-2 text-center">
                        <input
                          type="radio"
                          name={`dist-${cls.id}`}
                          aria-label={`${cls.name}: нұсқасыз`}
                          checked={value === null}
                          disabled={saving}
                          onChange={() => set(cls.id, null)}
                          className="size-4 pointer-coarse:size-5 cursor-pointer"
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Класс теряет вариант, который ученики уже начинали: результаты остаются, но тест пропадёт у класса */}
        {(() => {
          const started = rows.filter((c) => {
            const current = classVariant(c, group)
            return current && wanted.get(c.id) !== current && group.variants.find((v) => v.id === current)?.inUse
          })
          return started.length > 0 && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {started.map((c) => c.name).join(', ')}: қазіргі нұсқаны оқушылар бастаған. Нәтижелері сақталады,
              бірақ оларға жаңа нұсқа да ашылады. Нұсқаларды тестілеу басталғанға дейін бөлген дұрыс.
            </p>
          )
        })()}

        {/* Итог: какой вариант у каких классов */}
        <ul className="flex flex-col gap-0.5 text-xs text-gray-600">
          {group.variants.map((v) => {
            const names = rows.filter((c) => wanted.get(c.id) === v.id).map((c) => c.name)
            return (
              <li key={v.id}>
                <span className="font-medium text-gray-800">{v.variantNumber || 1}-нұсқа:</span>{' '}
                {names.length ? names.join(', ') : <span className="text-gray-400">ешкім</span>}
              </li>
            )
          })}
        </ul>
      </div>
    </Modal>
  )
}
