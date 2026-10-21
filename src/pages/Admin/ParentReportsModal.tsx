import { useMemo, useState } from 'react'
import { Modal } from '@/components/ui/Modal'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/context/ToastContext'
import type { ParentReportParams } from './exportParentReports'

type Props = Omit<ParentReportParams, 'showClassAverage'> & {
  isOpen: boolean
  onClose: () => void
}

/** Web Share с файлами есть в мобильных браузерах — на десктопе кнопка «Бөлісу» скрыта. */
function canShareFiles(): boolean {
  try {
    return typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [new File([''], 'x.pdf', { type: 'application/pdf' })] })
  } catch {
    return false
  }
}

export function ParentReportsModal({ isOpen, onClose, ...data }: Props) {
  const { showSuccess, showError } = useToast()
  const [showClassAverage, setShowClassAverage] = useState(true)
  // 'zip' | 'print' | `dl:${uid}` | `share:${uid}`
  const [busy, setBusy] = useState<string | null>(null)
  const shareSupported = useMemo(canShareFiles, [])

  const students = useMemo(
    () => [...data.classStudents].sort((a, b) => a.name.localeCompare(b.name)),
    [data.classStudents]
  )

  const params: ParentReportParams = { ...data, showClassAverage }

  const run = async (key: string, fn: (mod: typeof import('./exportParentReports')) => Promise<void>) => {
    setBusy(key)
    try {
      await fn(await import('./exportParentReports'))
    } catch (err) {
      showError(err instanceof Error ? err.message : 'PDF жасау қатесі')
    } finally {
      setBusy(null)
    }
  }

  const share = (studentId: string) => run(`share:${studentId}`, async (m) => {
    const file = await m.buildStudentReportFile(params, studentId)
    try {
      await navigator.share({ files: [file], title: file.name })
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      // Браузер мог отклонить share из-за истёкшего user activation — отдаём файл скачиванием
      m.downloadFile(file)
    }
  })

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Ата-аналарға есеп">
      <p className="text-sm text-gray-600 mb-3">
        Әр оқушыға жеке PDF — ата-ана тек өз баласының нәтижесін көреді.
      </p>

      <label className="flex items-center gap-2 text-sm text-gray-700 mb-4 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={showClassAverage}
          onChange={(e) => setShowClassAverage(e.target.checked)}
          className="w-4 h-4"
        />
        Сынып орташасын көрсету
      </label>

      <div className="flex flex-wrap gap-2 mb-4">
        <Button
          isLoading={busy === 'zip'}
          disabled={busy !== null}
          onClick={() => void run('zip', async (m) => {
            await m.exportParentReportsZip(params)
            showSuccess('ZIP жүктелді')
          })}
        >
          Барлығын ZIP-пен жүктеу
        </Button>
        <Button
          variant="secondary"
          isLoading={busy === 'print'}
          disabled={busy !== null}
          onClick={() => void run('print', (m) => m.exportParentReportsPrint(params))}
        >
          Басып шығаруға бір PDF
        </Button>
      </div>

      <div className="border border-gray-200 rounded-lg divide-y divide-gray-100 max-h-80 overflow-auto">
        {students.map((s) => (
          <div key={s.uid} className="flex items-center gap-2 px-3 py-2">
            <span className="flex-1 text-sm text-gray-900 truncate">{s.name}</span>
            <button
              disabled={busy !== null}
              onClick={() => void run(`dl:${s.uid}`, async (m) => {
                m.downloadFile(await m.buildStudentReportFile(params, s.uid))
              })}
              className="text-xs text-blue-600 hover:text-blue-800 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
            >
              {busy === `dl:${s.uid}` ? '...' : 'Жүктеу'}
            </button>
            {shareSupported && (
              <button
                disabled={busy !== null}
                onClick={() => void share(s.uid)}
                className="text-xs text-green-600 hover:text-green-800 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
              >
                {busy === `share:${s.uid}` ? '...' : 'Бөлісу'}
              </button>
            )}
          </div>
        ))}
      </div>
    </Modal>
  )
}
