import type { Content, TDocumentDefinitions, TableCell } from 'pdfmake/interfaces'
import type { TestResult, AppUser, TestBank } from '@/types'
import { getGrade, getResultTotal } from '@/utils/scoreUtils'
import { formatDate } from '@/utils/date'
import { buildClassReport, safeFileName, type SubjectMeta, type StudentReportRow, type ClassReport } from './buildClassReport'

// Модуль грузится только по клику (dynamic import из AdminResultsPage),
// поэтому pdfmake (~1 МБ со шрифтами) не попадает в основной бандл.

type PdfMakeApi = typeof import('pdfmake/build/pdfmake')

let pdfMakePromise: Promise<PdfMakeApi> | null = null

function loadPdfMake(): Promise<PdfMakeApi> {
  pdfMakePromise ??= (async () => {
    const [pdfMod, vfsMod] = await Promise.all([
      import('pdfmake/build/pdfmake'),
      import('pdfmake/build/vfs_fonts'),
    ])
    // UMD-сборка: в зависимости от interop экспорт лежит в default или в самом модуле
    const pdfMake = ((pdfMod as unknown as { default?: PdfMakeApi }).default ?? pdfMod) as PdfMakeApi
    const vfs = (vfsMod as unknown as { default?: unknown }).default ?? vfsMod
    pdfMake.addVirtualFileSystem(vfs as Parameters<PdfMakeApi['addVirtualFileSystem']>[0])
    return pdfMake
  })()
  return pdfMakePromise
}

export interface ParentReportParams {
  bank: TestBank
  className: string
  classStudents: AppUser[]
  bankResults: TestResult[]
  classId: string
  activeSubjects: SubjectMeta[]
  /** Показывать столбец «Сынып орташасы» */
  showClassAverage: boolean
}

interface ReportContext {
  bank: TestBank
  className: string
  activeSubjects: SubjectMeta[]
  showClassAverage: boolean
  report: ClassReport
  generatedAt: string
}

function makeContext(params: ParentReportParams): ReportContext {
  const { bank, className, classStudents, bankResults, classId, activeSubjects, showClassAverage } = params
  return {
    bank,
    className,
    activeSubjects,
    showClassAverage,
    report: buildClassReport({ classStudents, bankResults, classId }),
    generatedAt: formatDate(new Date()),
  }
}

// ─── Document layout ─────────────────────────────────────────────────────────

const GRAY = '#6B7280'
const HEADER_FILL = '#E5E7EB'

function studentPage(row: StudentReportRow, ctx: ReportContext): Content[] {
  const { bank, className, activeSubjects, showClassAverage, report } = ctx

  const header: TableCell[] = [
    { text: '#', style: 'th' },
    { text: 'Пән', style: 'th', alignment: 'left' },
    { text: 'Балл', style: 'th' },
    { text: '%', style: 'th' },
    { text: 'Баға', style: 'th' },
    ...(showClassAverage ? [{ text: 'Сынып орташасы', style: 'th' } as TableCell] : []),
  ]

  const body: TableCell[][] = [header]
  activeSubjects.forEach((s, i) => {
    const r = row.bySubject.get(s.subjectId)
    const avg = report.subjectAverages.get(s.subjectId)
    const avgCell: TableCell[] = showClassAverage
      ? [{ text: avg ? `${avg.avgPct}%` : '—', alignment: 'center', color: GRAY }]
      : []
    if (r) {
      body.push([
        { text: String(i + 1), alignment: 'center', color: GRAY },
        { text: s.subjectName },
        { text: `${r.correctCount} / ${getResultTotal(r)}`, alignment: 'center' },
        { text: `${r.score}%`, alignment: 'center' },
        { text: String(getGrade(r.score)), alignment: 'center', bold: true },
        ...avgCell,
      ])
    } else {
      body.push([
        { text: String(i + 1), alignment: 'center', color: GRAY },
        { text: s.subjectName },
        { text: 'Тапсырмаған', colSpan: 3, alignment: 'center', color: GRAY, italics: true },
        {},
        {},
        ...avgCell,
      ])
    }
  })

  // Итоговая строка
  const hasAny = row.totalQuestions > 0
  body.push([
    { text: '', fillColor: HEADER_FILL },
    { text: 'Барлығы', bold: true, fillColor: HEADER_FILL },
    { text: hasAny ? `${row.totalCorrect} / ${row.totalQuestions}` : '—', alignment: 'center', bold: true, fillColor: HEADER_FILL },
    { text: row.totalPct !== null ? `${row.totalPct}%` : '—', alignment: 'center', bold: true, fillColor: HEADER_FILL },
    { text: row.totalPct !== null ? String(getGrade(row.totalPct)) : '—', alignment: 'center', bold: true, fillColor: HEADER_FILL },
    ...(showClassAverage ? [{ text: '', fillColor: HEADER_FILL } as TableCell] : []),
  ])

  const widths = showClassAverage
    ? [22, '*', 60, 45, 40, 70]
    : [22, '*', 70, 55, 50]

  return [
    { text: 'Оқушының тест нәтижелері', style: 'title' },
    {
      columns: [
        {
          width: '*',
          stack: [
            { text: [{ text: 'Оқушы: ', color: GRAY }, { text: row.student.name, bold: true }] },
            { text: [{ text: 'Сынып: ', color: GRAY }, className] },
          ],
        },
        {
          width: 'auto',
          stack: [
            { text: [{ text: 'Оқу жылы: ', color: GRAY }, `${bank.academicYear}–${bank.academicYear + 1}`] },
            { text: [{ text: 'Тоқсан: ', color: GRAY }, String(bank.quarter)] },
            { text: bank.name },
          ],
        },
      ],
      columnGap: 16,
      margin: [0, 0, 0, 16],
    },
    {
      table: { headerRows: 1, widths, body },
      layout: {
        hLineColor: () => '#D1D5DB',
        vLineColor: () => '#D1D5DB',
        paddingTop: () => 5,
        paddingBottom: () => 5,
      },
    },
    { text: `Құрастырылған күні: ${ctx.generatedAt}`, style: 'note', margin: [0, 40, 0, 0] },
  ]
}

function documentFor(rows: StudentReportRow[], ctx: ReportContext): TDocumentDefinitions {
  const content: Content[] = []
  rows.forEach((row, i) => {
    const page = studentPage(row, ctx)
    if (i > 0) content.push({ text: '', pageBreak: 'before' })
    content.push(...page)
  })
  return {
    pageSize: 'A4',
    pageMargins: [40, 40, 40, 40],
    info: { title: 'Оқушының тест нәтижелері', creator: 'EduCore' },
    content,
    defaultStyle: { font: 'Roboto', fontSize: 11 },
    styles: {
      title: { fontSize: 16, bold: true, margin: [0, 0, 0, 12] },
      th: { bold: true, fillColor: HEADER_FILL, alignment: 'center', fontSize: 10 },
      note: { fontSize: 9, color: GRAY },
    },
  }
}

async function renderPdf(rows: StudentReportRow[], ctx: ReportContext): Promise<Blob> {
  const pdfMake = await loadPdfMake()
  return pdfMake.createPdf(documentFor(rows, ctx)).getBlob()
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  URL.revokeObjectURL(url)
}

function studentFileName(row: StudentReportRow, ctx: ReportContext): string {
  return safeFileName(`${row.student.name}_${ctx.className}_${ctx.bank.quarter}-тоқсан.pdf`)
}

// ─── Public API ──────────────────────────────────────────────────────────────

/** Ученики класса в алфавитном порядке (для списка в модалке и порядка страниц). */
function sortedRows(ctx: ReportContext): StudentReportRow[] {
  return [...ctx.report.rows].sort((a, b) => a.student.name.localeCompare(b.student.name))
}

/** PDF одного ученика. Возвращает файл — чтобы его можно было и скачать, и отправить через Web Share. */
export async function buildStudentReportFile(params: ParentReportParams, studentId: string): Promise<File> {
  const ctx = makeContext(params)
  const row = ctx.report.rows.find((r) => r.student.uid === studentId)
  if (!row) throw new Error('Оқушы табылмады')
  const blob = await renderPdf([row], ctx)
  return new File([blob], studentFileName(row, ctx), { type: 'application/pdf' })
}

export function downloadFile(file: File) {
  downloadBlob(file, file.name)
}

/** ZIP: отдельный PDF на каждого ученика — для рассылки родителям по одному. */
export async function exportParentReportsZip(params: ParentReportParams) {
  const ctx = makeContext(params)
  const { zipSync } = await import('fflate')
  const files: Record<string, Uint8Array> = {}
  // Ключи сравниваем без учёта регистра и Unicode-формы: в ZIP «Ахметов» и «АХМЕТОВ»
  // разные записи, но Windows/macOS при распаковке молча перезапишут одну другой
  const taken = new Set<string>()
  const key = (s: string) => s.normalize('NFC').toLocaleLowerCase()
  for (const row of sortedRows(ctx)) {
    const blob = await renderPdf([row], ctx)
    let name = studentFileName(row, ctx).normalize('NFC')
    // Однофамильцы с одинаковым ФИО не должны перезаписать друг друга
    for (let n = 2; taken.has(key(name)); n++) name = name.replace(/(?: \(\d+\))?\.pdf$/, ` (${n}).pdf`)
    taken.add(key(name))
    files[name] = new Uint8Array(await blob.arrayBuffer())
  }
  // PDF уже сжат — level 0 экономит время без потери в размере
  const zip = zipSync(files, { level: 0 })
  downloadBlob(
    new Blob([zip as BlobPart], { type: 'application/zip' }),
    safeFileName(`${ctx.className}_${ctx.bank.name}_ата-аналарға.zip`),
  )
}

/** Один многостраничный PDF (страница на ученика) — для печати и раздачи на собрании. */
export async function exportParentReportsPrint(params: ParentReportParams) {
  const ctx = makeContext(params)
  const blob = await renderPdf(sortedRows(ctx), ctx)
  downloadBlob(blob, safeFileName(`${ctx.className}_${ctx.bank.name}_ата-аналарға.pdf`))
}
