import { collection, documentId, getDocs, query, where, type QueryConstraint } from 'firebase/firestore'
import { db } from '@/services/firebase'

/** Firestore: не больше 30 значений в `in`. */
const IN_LIMIT = 30

/**
 * Документы по списку id — читаются только они (а не вся коллекция), запросы по 30 id идут параллельно.
 * Порядок — как в `ids`; удалённых документов в ответе нет. Дополнительные условия (`extra`) отсекают документы
 * на сервере — за отсечённые чтения не списываются.
 */
export async function getDocsByIds<T>(
  collectionName: string,
  ids: readonly string[],
  toItem: (id: string, data: Record<string, unknown>) => T,
  extra: QueryConstraint[] = [],
): Promise<T[]> {
  const unique = [...new Set(ids.filter(Boolean))]
  if (unique.length === 0) return []
  const chunks: string[][] = []
  for (let i = 0; i < unique.length; i += IN_LIMIT) chunks.push(unique.slice(i, i + IN_LIMIT))
  const snaps = await Promise.all(
    chunks.map((chunk) => getDocs(query(collection(db, collectionName), where(documentId(), 'in', chunk), ...extra))),
  )
  // В порядке входного списка (Firestore возвращает каждую порцию по id)
  const order = new Map(unique.map((id, i) => [id, i]))
  return snaps
    .flatMap((snap) => snap.docs)
    .sort((a, b) => order.get(a.id)! - order.get(b.id)!)
    .map((d) => toItem(d.id, d.data()))
}
