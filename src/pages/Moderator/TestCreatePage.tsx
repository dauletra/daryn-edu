import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import { createTest, getSubjects, getTestsByBank } from '@/services/db'
import { useToast } from '@/context/ToastContext'
import { useBank } from '@/context/BankContext'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { PageHeader } from '@/components/ui/PageHeader'
import { formatBankTitle, isBankOpen } from '@/utils/testTitle'
import type { ClassLevel } from '@/types'
import { LANGUAGES } from '@/types'
import {
  DEFAULT_TEST_SETTINGS,
  parseTestFormMemory,
  settingsForSubject,
  variantNumbers,
  type TestFormMemory,
  type TestFormSettings,
} from '@/utils/testFormDefaults'

const CLASS_LEVELS: ClassLevel[] = [7, 8, 9, 10, 11]

const memoryKey = (uid: string) => `test-form:${uid}`

function readMemory(uid: string | undefined): TestFormMemory {
  if (!uid) return {}
  try { return parseTestFormMemory(localStorage.getItem(memoryKey(uid))) } catch { return {} }
}

export function TestCreatePage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { showSuccess, showError } = useToast()
  const { banks, selectedBankId, loading: loadingBanks } = useBank()
  const { data: subjects, loading: loadingSubjects } = useFirestoreQuery(() => getSubjects())

  // Only banks the admin opened; preselect the header's bank when it's one of them
  const openBanks = banks.filter(isBankOpen)
  const [bankChoice, setBankChoice] = useState<string | null>(null)
  const isOpenId = (id: string | null) => !!id && openBanks.some((b) => b.id === id)
  const testBankId = isOpenId(bankChoice)
    ? bankChoice!
    : isOpenId(selectedBankId) ? selectedBankId : openBanks[0]?.id ?? ''
  // Тесты банка: занятые номера вариантов и настройки моих прошлых тестов (≈ десятки reads)
  const { data: bankTests } = useFirestoreQuery(
    () => (testBankId ? getTestsByBank(testBankId) : Promise.resolve([])),
    [testBankId]
  )

  // Форма начинается с того, что модератор делал в прошлый раз: предмет, параллель
  // и настройки этого предмета (время, число вопросов, инструменты)
  const [memory] = useState(() => readMemory(user?.uid))
  const [initial] = useState(() =>
    memory.subjectId ? settingsForSubject(memory.subjectId, memory, []) : DEFAULT_TEST_SETTINGS)
  const [subjectChoice, setSubjectChoice] = useState<string | null>(null)
  const subjectId = subjectChoice
    ?? (subjects?.some((s) => s.id === memory.subjectId) ? memory.subjectId! : subjects?.length === 1 ? subjects[0].id : '')
  const [classLevel, setClassLevel] = useState<ClassLevel>(memory.classLevel ?? 10)
  const [language, setLanguage] = useState(initial.language)
  const [timeLimit, setTimeLimit] = useState(String(initial.timeLimit))
  const [questionCount, setQuestionCount] = useState(String(initial.questionCount))
  const [allowCalculator, setAllowCalculator] = useState(initial.allowCalculator)
  const [allowPeriodicTable, setAllowPeriodicTable] = useState(initial.allowPeriodicTable)
  const [allowSolubilityTable, setAllowSolubilityTable] = useState(initial.allowSolubilityTable)
  const [allowActivitySeries, setAllowActivitySeries] = useState(initial.allowActivitySeries)

  const applySettings = (st: TestFormSettings) => {
    setLanguage(st.language)
    setTimeLimit(String(st.timeLimit))
    setQuestionCount(String(st.questionCount))
    setAllowCalculator(st.allowCalculator)
    setAllowPeriodicTable(st.allowPeriodicTable)
    setAllowSolubilityTable(st.allowSolubilityTable)
    setAllowActivitySeries(st.allowActivitySeries)
  }
  const handleSubjectChange = (id: string) => {
    setSubjectChoice(id)
    if (id) applySettings(settingsForSubject(id, memory, (bankTests ?? []).filter((t) => t.createdBy === user?.uid)))
  }

  // Номер варианта: первый свободный в банке для предмета/параллели/языка, пока модератор
  // не ввёл свой. Повтор номера даёт два теста с одинаковым названием.
  const variants = subjectId && bankTests ? variantNumbers(bankTests, { subjectId, classLevel, language }) : null
  const [variantTyped, setVariantTyped] = useState<{ key: string; value: string } | null>(null)
  const variantKey = `${testBankId}|${subjectId}|${classLevel}|${language}`
  const variantNumber = variantTyped?.key === variantKey ? variantTyped.value : String(variants?.next ?? 1)
  const variantTaken = !!variants?.taken.includes(Number(variantNumber))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const newErrors: Record<string, string> = {}
    if (!testBankId) newErrors.bank = 'Тест банкін таңдаңыз'
    if (!subjectId) newErrors.subject = 'Пәнді таңдаңыз'
    if (!language.trim()) newErrors.language = 'Тілді көрсетіңіз'
    if (!variantNumber || Number(variantNumber) < 1) newErrors.variantNumber = 'Нұсқа нөмірін көрсетіңіз'
    if (!timeLimit || Number(timeLimit) < 1) newErrors.timeLimit = 'Уақытты көрсетіңіз'
    if (!questionCount || Number(questionCount) < 1) newErrors.questionCount = 'Санды көрсетіңіз'
    setErrors(newErrors)
    if (Object.keys(newErrors).length > 0) return

    const selectedSubject = subjects?.find((s) => s.id === subjectId)
    if (!selectedSubject) {
      showError('Пән табылмады')
      return
    }

    setSubmitting(true)
    try {
      const settings: TestFormSettings = {
        language: language.trim(),
        timeLimit: Number(timeLimit),
        questionCount: Number(questionCount),
        allowCalculator,
        allowPeriodicTable,
        allowSolubilityTable,
        allowActivitySeries,
      }
      const testId = await createTest({
        testBankId,
        classLevel,
        subjectId,
        subject: selectedSubject.name,
        language: language.trim(),
        variantNumber: Number(variantNumber),
        createdBy: user!.uid,
        timeLimit: Number(timeLimit),
        questionCount: Number(questionCount),
        allowCalculator,
        allowPeriodicTable,
        allowSolubilityTable,
        allowActivitySeries,
      })
      try {
        const next: TestFormMemory = { subjectId, classLevel, bySubject: { ...memory.bySubject, [subjectId]: settings } }
        localStorage.setItem(memoryKey(user!.uid), JSON.stringify(next))
      } catch { /* storage unavailable: the form just starts from defaults next time */ }
      showSuccess('Тест жасалды')
      navigate(`/moderator/tests/${testId}/edit`)
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Жасау қатесі')
    } finally {
      setSubmitting(false)
    }
  }

  if (loadingSubjects || loadingBanks) return <LoadingSpinner />

  if (openBanks.length === 0) {
    return (
      <div className="max-w-lg">
        <PageHeader title="Тест жасау" back={{ to: '/moderator/tests', label: 'Тесттерге оралу' }} />
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-sm text-amber-800">
          <p className="font-medium">Тест жасауға ашық банк жоқ.</p>
          <p className="mt-1">Әкімшіге хабарласыңыз.</p>
          <Button variant="secondary" className="mt-4" onClick={() => navigate('/moderator/tests')}>
            Тесттерге оралу
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-lg">
      <PageHeader title="Тест жасау" back={{ to: '/moderator/tests', label: 'Тесттерге оралу' }} />
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 bg-white rounded-xl shadow-sm p-4 sm:p-6">
        <div className="flex flex-col gap-1 rounded-lg border-2 border-blue-300 bg-blue-50 p-3">
          <label className="text-sm font-semibold text-blue-900">Тест банкі</label>
          <select
            value={testBankId}
            onChange={(e) => setBankChoice(e.target.value)}
            className="px-3 py-2 border border-blue-300 rounded-lg bg-white font-medium text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {openBanks.map((b) => (
              <option key={b.id} value={b.id}>{formatBankTitle(b)}</option>
            ))}
          </select>
          <p className="text-xs text-blue-800">Тест осы банкте жасалады — дұрыс таңдалғанын тексеріңіз.</p>
          {errors.bank && <p className="text-sm text-red-600">{errors.bank}</p>}
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-gray-700">Пән</label>
          <select
            value={subjectId}
            onChange={(e) => handleSubjectChange(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Пәнді таңдаңыз</option>
            {subjects?.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          {errors.subject && <p className="text-sm text-red-600">{errors.subject}</p>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-gray-700">Сынып</label>
            <select
              value={classLevel}
              onChange={(e) => setClassLevel(Number(e.target.value) as ClassLevel)}
              className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {CLASS_LEVELS.map((l) => (
                <option key={l} value={l}>{l} сынып</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <Input
              label="Нұсқа нөмірі"
              type="number"
              value={variantNumber}
              onChange={(e) => setVariantTyped({ key: variantKey, value: e.target.value })}
              error={errors.variantNumber}
              min="1"
            />
            {variantTaken ? (
              <p className="text-xs text-amber-700">Бұл нұсқа банкте бар — екі тесттің атауы бірдей болады</p>
            ) : variants && variants.taken.length > 0 ? (
              <p className="text-xs text-gray-500">Банкте бар нұсқалар: {variants.taken.join(', ')}</p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-sm font-medium text-gray-700">Тіл</label>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {LANGUAGES.map((l) => (
              <option key={l.value} value={l.value}>{l.label}</option>
            ))}
          </select>
          {errors.language && <p className="text-sm text-red-600">{errors.language}</p>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Уақыт шегі (минут)"
            type="number"
            value={timeLimit}
            onChange={(e) => setTimeLimit(e.target.value)}
            error={errors.timeLimit}
            min="1"
          />
          <Input
            label="Оқушыға арналған сұрақтар саны"
            type="number"
            value={questionCount}
            onChange={(e) => setQuestionCount(e.target.value)}
            error={errors.questionCount}
            min="1"
          />
        </div>

        <div className="flex flex-col gap-2">
          <label className="text-sm font-medium text-gray-700">Қол жетімді құралдар</label>
          <div className="flex flex-col gap-2 px-3 py-2 border border-gray-200 rounded-lg">
            <label className="flex items-center gap-2 py-0.5 pointer-coarse:py-2 text-sm text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={allowCalculator}
                onChange={(e) => setAllowCalculator(e.target.checked)}
                className="w-4 h-4 pointer-coarse:w-5 pointer-coarse:h-5 shrink-0 cursor-pointer"
              />
              🧮 Калькулятор
            </label>
            <label className="flex items-center gap-2 py-0.5 pointer-coarse:py-2 text-sm text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={allowPeriodicTable}
                onChange={(e) => setAllowPeriodicTable(e.target.checked)}
                className="w-4 h-4 pointer-coarse:w-5 pointer-coarse:h-5 shrink-0 cursor-pointer"
              />
              ⚛️ Менделеев кестесі
            </label>
            <label className="flex items-center gap-2 py-0.5 pointer-coarse:py-2 text-sm text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={allowSolubilityTable}
                onChange={(e) => setAllowSolubilityTable(e.target.checked)}
                className="w-4 h-4 pointer-coarse:w-5 pointer-coarse:h-5 shrink-0 cursor-pointer"
              />
              💧 Ерігіштік кестесі
            </label>
            <label className="flex items-center gap-2 py-0.5 pointer-coarse:py-2 text-sm text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={allowActivitySeries}
                onChange={(e) => setAllowActivitySeries(e.target.checked)}
                className="w-4 h-4 pointer-coarse:w-5 pointer-coarse:h-5 shrink-0 cursor-pointer"
              />
              ⚡ Металдардың белсенділік қатары
            </label>
          </div>
        </div>

        {/* Телефон: кнопки закреплены внизу экрана, чтобы не листать длинную форму */}
        <div className="sticky bottom-0 z-10 -mx-4 -mb-4 mt-2 flex gap-2 rounded-b-xl border-t border-gray-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:static sm:m-0 sm:mt-2 sm:justify-end sm:border-0 sm:p-0">
          <Button variant="secondary" type="button" onClick={() => navigate('/moderator/tests')} className="flex-1 sm:flex-none">
            Болдырмау
          </Button>
          <Button type="submit" isLoading={submitting} className="flex-1 sm:flex-none">Жасау</Button>
        </div>
      </form>
    </div>
  )
}
