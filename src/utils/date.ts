import type { Timestamp } from 'firebase/firestore'

/** Hides Timestamp.toDate() vs Date detection. */
export function toDate(t: Timestamp | Date | undefined | null): Date | null {
  if (!t) return null
  if (t instanceof Date) return t
  if (typeof (t as Timestamp).toDate === 'function') return (t as Timestamp).toDate()
  return null
}

const pad = (n: number) => String(n).padStart(2, '0')

/** ДД.ММ.ГГГГ — вручную, т.к. формат kk-KZ в разных браузерах отличается. */
export function formatDate(d: Date): string {
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`
}

/** ДД.ММ.ГГГГ ЧЧ:ММ */
export function formatDateTime(d: Date): string {
  return `${formatDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
