import { useState } from 'react'
import { useFirestoreQuery } from '@/hooks/useFirestoreQuery'
import { getAiSettingsFn, saveAiLimitsFn, saveAiSettingsFn, type AiSettings } from '@/services/db'
import { useToast } from '@/context/ToastContext'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { PageHeader } from '@/components/ui/PageHeader'

/** Price per 1M tokens (input / output), Anthropic API rates. */
const MODEL_OPTIONS = [
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', note: 'Сапа мен бағаның тепе-теңдігі', price: '$2 / $10' },
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', note: 'Ең жоғары сапа', price: '$4 / $20' },
  { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5', note: 'Ең арзан әрі жылдам', price: '$1 / $5' },
  { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6', note: 'Алдыңғы буын', price: '$3 / $15' },
]

const CUSTOM = '__custom'

/** Same rule as the server: lowercase letters, digits, dots, dashes. */
const MODEL_ID_PATTERN = /^[a-z0-9][a-z0-9.-]{2,99}$/

/** Same bounds as the server (functions/src/ai/topicLimit.ts). */
const TOPIC_MAX_LENGTH_MIN = 100
const TOPIC_MAX_LENGTH_MAX = 10_000

export function AiSettingsPage() {
  const { data, loading, error, refetch } = useFirestoreQuery(() => getAiSettingsFn())

  if (loading) return <LoadingSpinner />

  return (
    <div className="max-w-2xl">
      <PageHeader title="AI баптаулары" />
      {data ? (
        // Remount the forms with fresh state after each save
        <div className="flex flex-col gap-6">
          <AiSettingsForm key={`${data.model}|${data.keyMask}`} settings={data} onSaved={refetch} />
          <TopicLimitForm key={data.topicMaxLength} current={data.topicMaxLength} onSaved={refetch} />
        </div>
      ) : (
        <p className="text-red-600">Баптауларды жүктеу мүмкін болмады{error ? `: ${error}` : ''}</p>
      )}
    </div>
  )
}

function AiSettingsForm({ settings, onSaved }: { settings: AiSettings; onSaved: () => void }) {
  const { showSuccess, showError } = useToast()
  const isKnownModel = MODEL_OPTIONS.some((m) => m.id === settings.model)
  const [selected, setSelected] = useState(isKnownModel ? settings.model : CUSTOM)
  const [customModel, setCustomModel] = useState(isKnownModel ? '' : settings.model)
  const [apiKey, setApiKey] = useState('')
  const [modelError, setModelError] = useState('')
  const [pending, setPending] = useState<'check' | 'save' | null>(null)

  const submit = async (dryRun: boolean) => {
    const model = selected === CUSTOM ? customModel.trim() : selected
    if (!MODEL_ID_PATTERN.test(model)) {
      setModelError('Модель ID-і дұрыс емес. Мысалы: claude-sonnet-5-5')
      return
    }
    setModelError('')
    setPending(dryRun ? 'check' : 'save')
    try {
      await saveAiSettingsFn({ apiKey: apiKey.trim() || undefined, model, dryRun })
      if (dryRun) {
        showSuccess('Кілт пен модель жұмыс істейді')
      } else {
        showSuccess('AI баптаулары сақталды')
        onSaved()
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Сақтау қатесі')
    } finally {
      setPending(null)
    }
  }

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault()
        void submit(false)
      }}
    >
      <section className="bg-white rounded-xl shadow-sm p-4 sm:p-6 flex flex-col gap-4">
        <h2 className="text-lg font-semibold text-gray-900">Claude API кілті</h2>
        <div className="text-sm text-gray-600">
          Ағымдағы кілт:{' '}
          {settings.keyMask ? (
            <span className="font-mono text-gray-900 break-all">{settings.keyMask}</span>
          ) : (
            <span className="text-red-600">орнатылмаған</span>
          )}
          <span className="ml-2 text-xs text-gray-400">
            ({settings.keySource === 'firestore' ? 'осы бетте сақталған' : 'әдепкі, сервер құпиясы'})
          </span>
        </div>
        <Input
          id="ai-api-key"
          label="Жаңа API кілті"
          type="password"
          autoComplete="off"
          placeholder="sk-ant-..."
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
        />
        <p className="text-xs text-gray-500">
          Бос қалдырсаңыз, ағымдағы кілт сақталады. Кілт тек серверде сақталады және браузерге қайтарылмайды.
        </p>
      </section>

      <section className="bg-white rounded-xl shadow-sm p-4 sm:p-6 flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-gray-900">Модель</h2>
        <p className="text-xs text-gray-500">
          Сұрақтарды генерациялау мен анықтамалар үшін ортақ. Баға — 1 млн токен үшін (кіріс / шығыс).
        </p>
        {MODEL_OPTIONS.map((m) => (
          <label
            key={m.id}
            className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer ${
              selected === m.id ? 'border-blue-500 bg-blue-50' : 'border-gray-200 hover:bg-gray-50'
            }`}
          >
            <input
              type="radio"
              name="ai-model"
              className="mt-1 shrink-0 pointer-coarse:size-5"
              checked={selected === m.id}
              onChange={() => setSelected(m.id)}
            />
            <span className="min-w-0 flex-1">
              <span className="font-medium text-gray-900">{m.label}</span>
              {m.id === settings.defaultModel && <span className="ml-2 text-xs text-blue-600">әдепкі</span>}
              <span className="block text-sm text-gray-500">{m.note}</span>
              <span className="block text-xs text-gray-400 font-mono break-all">{m.id}</span>
            </span>
            <span className="shrink-0 text-xs sm:text-sm text-gray-600 whitespace-nowrap">{m.price}</span>
          </label>
        ))}
        <label
          className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer ${
            selected === CUSTOM ? 'border-blue-500 bg-blue-50' : 'border-gray-200 hover:bg-gray-50'
          }`}
        >
          <input
            type="radio"
            name="ai-model"
            className="mt-1 shrink-0 pointer-coarse:size-5"
            checked={selected === CUSTOM}
            onChange={() => setSelected(CUSTOM)}
          />
          <span className="min-w-0 flex-1">
            <span className="font-medium text-gray-900">Басқа модель (қолмен енгізу)</span>
            <span className="block text-sm text-gray-500">
              Жаңа модель шықса немесе атауы өзгерсе. Сақтау кезінде тексеріледі.
            </span>
          </span>
        </label>
        {selected === CUSTOM && (
          <Input
            id="ai-custom-model"
            placeholder="claude-..."
            value={customModel}
            onChange={(e) => setCustomModel(e.target.value)}
            error={modelError}
          />
        )}
        {selected !== CUSTOM && modelError && <p className="text-sm text-red-500">{modelError}</p>}
      </section>

      <div className="flex justify-end gap-2 [&>button]:flex-1 sm:[&>button]:flex-none">
        <Button
          type="button"
          variant="secondary"
          isLoading={pending === 'check'}
          disabled={pending !== null}
          onClick={() => void submit(true)}
        >
          Тексеру
        </Button>
        <Button type="submit" isLoading={pending === 'save'} disabled={pending !== null}>
          Сақтау
        </Button>
      </div>
    </form>
  )
}

/** Max length of the topic moderators give the AI question generator. */
function TopicLimitForm({ current, onSaved }: { current: number; onSaved: () => void }) {
  const { showSuccess, showError } = useToast()
  const [value, setValue] = useState(String(current))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    const n = Number(value)
    if (!Number.isInteger(n) || n < TOPIC_MAX_LENGTH_MIN || n > TOPIC_MAX_LENGTH_MAX) {
      setError(`${TOPIC_MAX_LENGTH_MIN}–${TOPIC_MAX_LENGTH_MAX} аралығындағы бүтін сан`)
      return
    }
    setError('')
    setSaving(true)
    try {
      await saveAiLimitsFn({ topicMaxLength: n })
      showSuccess('Лимит сақталды')
      onSaved()
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Сақтау қатесі')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      className="bg-white rounded-xl shadow-sm p-4 sm:p-6 flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <h2 className="text-lg font-semibold text-gray-900">Сұрақ генерациясы</h2>
      <Input
        id="ai-topic-max-length"
        label="Тақырып мәтінінің ең үлкен ұзындығы (таңба)"
        type="number"
        inputMode="numeric"
        min={TOPIC_MAX_LENGTH_MIN}
        max={TOPIC_MAX_LENGTH_MAX}
        step={1}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        error={error}
      />
      <p className="text-xs text-gray-500">
        Модератор AI арқылы сұрақ жасағанда «Тақырып» өрісіне жаза алатын таңба саны. Ұзын мәтін көбірек токен жұмсайды.
        Өзгеріс бір минут ішінде күшіне енеді.
      </p>
      <div className="flex justify-end [&>button]:flex-1 sm:[&>button]:flex-none">
        <Button type="submit" isLoading={saving} disabled={saving || value === String(current)}>
          Сақтау
        </Button>
      </div>
    </form>
  )
}
