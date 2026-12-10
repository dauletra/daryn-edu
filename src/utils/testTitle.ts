// Used internally when saving a test to Firestore
export function generateTestTitle(data: {
  subject: string
  classLevel: number
  variantNumber: number
}): string {
  return `${data.subject} - ${data.classLevel} сын. - Нұсқа ${data.variantNumber}`
}

/** Title shown to students: without the variant number (they shouldn't compare variants). */
export function studentTestTitle(title: string): string {
  return title.replace(/ - (Нұсқа|Вариант) \d+$/, '')
}

export function formatTestTitle(test: {
  subject: string
  language: string
  classLevel: number
  variantNumber: number
}): string {
  const langLabel =
    test.language === 'ru' ? ' (рус)' :
    test.language === 'en' ? ' (eng)' :
    ''
  return `${test.subject}${langLabel} · ${test.classLevel} сын · нұс ${test.variantNumber}`
}

// Название банка само по себе неоднозначно («Әкімшілік тест» бывает каждую четверть)
export function formatBankTitle(bank: {
  name: string
  quarter: number
  academicYear: number
}): string {
  return `${bank.name} · ${bank.quarter}-тоқсан · ${bank.academicYear}–${bank.academicYear + 1}`
}

// Старые банки без поля locked считаются открытыми
export function isBankOpen(bank: { locked?: boolean } | null | undefined): boolean {
  return !!bank && bank.locked !== true
}
