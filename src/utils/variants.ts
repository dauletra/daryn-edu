import type { Class, Test } from '@/types'

/**
 * Variants of one test: tests of the same bank, subject, class level and language that
 * differ only by variantNumber. A class takes exactly one variant of a group, so
 * neighbouring classes can't copy from each other and a student never sees two.
 */
export type VariantTest = Pick<
  Test,
  'id' | 'testBankId' | 'subjectId' | 'subject' | 'classLevel' | 'language' | 'variantNumber' | 'published'
>
type ClassLike = Pick<Class, 'id' | 'name' | 'assignedTests'> & { archived?: boolean }

export function variantGroupKey(t: Pick<Test, 'testBankId' | 'subjectId' | 'classLevel' | 'language'>): string {
  return `${t.testBankId}|${t.subjectId}|${t.classLevel}|${t.language}`
}

export interface VariantGroup<T extends VariantTest = VariantTest> {
  key: string
  subjectId: string
  subject: string
  classLevel: number
  language: string
  /** By variant number. */
  variants: T[]
}

/** Groups tests into variant groups: by subject (Kazakh order), then language. */
export function variantGroups<T extends VariantTest>(tests: T[]): VariantGroup<T>[] {
  const groups = new Map<string, VariantGroup<T>>()
  for (const t of tests) {
    const key = variantGroupKey(t)
    let g = groups.get(key)
    if (!g) {
      g = { key, subjectId: t.subjectId, subject: t.subject, classLevel: t.classLevel, language: t.language, variants: [] }
      groups.set(key, g)
    }
    g.variants.push(t)
  }
  for (const g of groups.values()) g.variants.sort((a, b) => (a.variantNumber || 1) - (b.variantNumber || 1))
  return [...groups.values()].sort(
    // ?? '': old documents may lack a field — a missing one must not break the list
    (a, b) => (a.subject ?? '').localeCompare(b.subject ?? '', 'kk') || a.classLevel - b.classLevel
      || (a.language ?? '').localeCompare(b.language ?? ''),
  )
}

/** The variant of the group the class has now (the first one, if an old class has several). */
export function classVariant(cls: Pick<Class, 'assignedTests'>, group: Pick<VariantGroup, 'variants'>): string | null {
  const assigned = new Set(cls.assignedTests ?? [])
  return group.variants.find((v) => assigned.has(v.id))?.id ?? null
}

/** Current classes that have the test, by name: what the variant is shown with. */
export function classesUsing<C extends ClassLike>(testId: string, classes: C[]): C[] {
  return classes
    .filter((c) => !c.archived && c.assignedTests?.includes(testId))
    .sort((a, b) => a.name.localeCompare(b.name, 'kk'))
}

export function classNamesUsing(testId: string, classes: ClassLike[]): string {
  return classesUsing(testId, classes).map((c) => c.name).join(', ')
}

/**
 * Variants handed out in turn, in class order: 9А→1, 9Ә→2, 9Б→3, 9В→1… so classes next to
 * each other get different variants. Only published variants take part.
 */
export function autoDistribute(classIds: string[], variants: Pick<VariantTest, 'id' | 'published'>[]): Map<string, string> {
  const usable = variants.filter((v) => v.published)
  const out = new Map<string, string>()
  if (usable.length === 0) return out
  classIds.forEach((id, i) => out.set(id, usable[i % usable.length].id))
  return out
}

/** One class's change: the variant it gets (or none) and the other variants it loses. */
export interface ClassTestChange {
  classId: string
  addId: string | null
  removeIds: string[]
}

/**
 * Writes needed to reach the wanted variant per class (null = none of the group).
 * Classes already as wanted are left out; extra variants of an old class are removed.
 */
export function variantChanges(
  classes: Pick<Class, 'id' | 'assignedTests'>[],
  group: Pick<VariantGroup, 'variants'>,
  wanted: Map<string, string | null>,
): ClassTestChange[] {
  const groupIds = group.variants.map((v) => v.id)
  const out: ClassTestChange[] = []
  for (const cls of classes) {
    if (!wanted.has(cls.id)) continue
    const target = wanted.get(cls.id) ?? null
    const has = groupIds.filter((id) => cls.assignedTests?.includes(id))
    const removeIds = has.filter((id) => id !== target)
    const addId = target && !has.includes(target) ? target : null
    if (addId || removeIds.length > 0) out.push({ classId: cls.id, addId, removeIds })
  }
  return out
}
