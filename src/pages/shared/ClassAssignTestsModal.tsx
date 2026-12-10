import { useMemo, useState } from 'react'
import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import { applyClassTestChanges, getClasses, getTestsByBank } from '@/services/db'
import { useToast } from '@/context/ToastContext'
import { Button } from '@/components/ui/Button'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { Modal } from '@/components/ui/Modal'
import { formatBankTitle } from '@/utils/testTitle'
import { classesUsing, classVariant, variantChanges, variantGroups } from '@/utils/variants'
import type { Class, TestBank } from '@/types'

const LANG_LABEL: Record<string, string> = { ru: ' (рус)', en: ' (eng)' }

interface ClassAssignTestsModalProps {
  cls: Class
  /** Banks of the class's academic year, newest first. */
  banks: TestBank[]
  /** Bank to start with: the class's active bank. */
  initialBankId: string
  onClose: () => void
  onSaved: () => void
}

/**
 * Tests for one class: only its parallel, one variant per subject. Next to each variant —
 * which other classes take it, so the teacher doesn't have to remember variant numbers.
 */
export function ClassAssignTestsModal({ cls, banks, initialBankId, onClose, onSaved }: ClassAssignTestsModalProps) {
  const { showSuccess, showError } = useToast()
  const [bankId, setBankId] = useState(initialBankId)
  const { data: bankTests, loading: loadingTests } = useFirestoreQuery(() => getTestsByBank(bankId), [bankId])
  // Кто ещё сдаёт вариант: все классы (несколько десятков reads), только пока окно открыто
  const { data: allClasses, loading: loadingClasses } = useFirestoreQuery(() => getClasses())
  // groupKey → chosen variant id; a group not in the map keeps what the class has
  const [choice, setChoice] = useState<Map<string, string | null>>(new Map())
  const [saving, setSaving] = useState(false)

  const groups = useMemo(
    () => variantGroups(
      (bankTests ?? []).filter((t) => t.published && (cls.classLevel === undefined || t.classLevel === cls.classLevel)),
    ),
    [bankTests, cls.classLevel]
  )
  const otherClasses = useMemo(() => (allClasses ?? []).filter((c) => c.id !== cls.id), [allClasses, cls.id])

  const changes = useMemo(
    () => groups.flatMap((g) =>
      choice.has(g.key) ? variantChanges([cls], g, new Map([[cls.id, choice.get(g.key) ?? null]])) : []),
    [groups, choice, cls]
  )

  const pick = (groupKey: string, testId: string | null) =>
    setChoice((prev) => new Map(prev).set(groupKey, testId))

  const handleSave = async () => {
    if (changes.length === 0) return
    setSaving(true)
    try {
      await applyClassTestChanges(changes)
      showSuccess('Сыныптың тесттері сақталды')
      onSaved()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Тағайындау қатесі')
    } finally {
      setSaving(false)
    }
  }

  const bank = banks.find((b) => b.id === bankId)

  return (
    <Modal
      isOpen
      onClose={() => !saving && onClose()}
      title={`Тесттер — ${cls.name}`}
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
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor="assign-bank" className="text-sm font-medium text-gray-700">Тест банкі</label>
          <select
            id="assign-bank"
            value={bankId}
            onChange={(e) => { setBankId(e.target.value); setChoice(new Map()) }}
            disabled={saving}
            className="px-3 py-2 border border-gray-300 rounded-lg bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {banks.map((b) => (
              <option key={b.id} value={b.id}>
                {formatBankTitle(b)}{b.id === cls.activeBankId ? ' — белсенді' : ''}
              </option>
            ))}
          </select>
          {bank && cls.activeBankId && bank.id !== cls.activeBankId && (
            <p className="text-xs text-amber-700">Бұл банк сыныпта белсенді емес: оқушылар тесттерді банк ауысқанда көреді.</p>
          )}
        </div>

        <p className="text-sm text-gray-500">
          {cls.classLevel ? `${cls.classLevel} сынып тесттері. ` : ''}Әр пәннен бір нұсқа таңдаңыз — көршілес сыныптарға әртүрлі нұсқа берген дұрыс.
        </p>

        {loadingTests || loadingClasses ? (
          <LoadingSpinner />
        ) : groups.length === 0 ? (
          <p className="text-sm text-gray-500 py-2">Бұл банкте {cls.classLevel ? `${cls.classLevel} сыныпқа ` : ''}жарияланған тест жоқ.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {groups.map((g) => {
              const current = classVariant(cls, g)
              const selected = choice.has(g.key) ? choice.get(g.key) ?? null : current
              const replacing = current && selected !== current ? g.variants.find((v) => v.id === current) : null
              return (
                <fieldset key={g.key} className="border border-gray-200 rounded-lg px-4 py-3">
                  <legend className="px-1 text-sm font-semibold text-gray-900">
                    {g.subject}{LANG_LABEL[g.language] ?? ''}
                    {cls.classLevel === undefined && <span className="font-normal text-gray-500"> · {g.classLevel} сынып</span>}
                  </legend>
                  <div className="flex flex-col">
                    {!current && (
                      <VariantOption
                        name={g.key}
                        checked={selected === null}
                        disabled={saving}
                        onChange={() => pick(g.key, null)}
                        label={<span className="text-gray-500">Тағайындамау</span>}
                      />
                    )}
                    {g.variants.map((v) => {
                      const others = classesUsing(v.id, otherClasses).map((c) => c.name)
                      return (
                        <VariantOption
                          key={v.id}
                          name={g.key}
                          checked={selected === v.id}
                          disabled={saving}
                          onChange={() => pick(g.key, v.id)}
                          label={<span className="font-medium text-gray-900">{v.variantNumber || 1}-нұсқа</span>}
                          hint={
                            <>
                              {v.id === current && <span className="text-green-700">✓ осы сынып</span>}
                              {v.id === current && others.length > 0 && ' · '}
                              {others.length > 0
                                ? <span className="text-gray-500">{others.join(', ')}</span>
                                : v.id !== current && <span className="text-gray-400">ешкім</span>}
                            </>
                          }
                        />
                      )
                    })}
                  </div>
                  {replacing && (
                    <p className="mt-1 text-xs text-amber-700">
                      {replacing.variantNumber || 1}-нұсқа сыныптан алынады
                      {replacing.inUse ? '. Оны бастаған оқушылардың нәтижелері сақталады, бірақ оларға жаңа нұсқа да ашылады' : ''}.
                    </p>
                  )}
                </fieldset>
              )
            })}
          </div>
        )}
      </div>
    </Modal>
  )
}

function VariantOption({ name, checked, disabled, onChange, label, hint }: {
  name: string
  checked: boolean
  disabled: boolean
  onChange: () => void
  label: React.ReactNode
  hint?: React.ReactNode
}) {
  return (
    <label className="flex items-center gap-3 py-1.5 pointer-coarse:py-2.5 cursor-pointer">
      <input
        type="radio"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="size-4 pointer-coarse:size-5 shrink-0 cursor-pointer"
      />
      <span className="w-20 shrink-0 text-sm">{label}</span>
      {hint && <span className="min-w-0 text-xs">{hint}</span>}
    </label>
  )
}
