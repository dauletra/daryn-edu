import type { DocumentData, DocumentSnapshot } from "firebase-admin/firestore";

/** Fallback for legacy tests without timeLimit. */
export const DEFAULT_TIME_LIMIT_MIN = 40;

/** Slack after the deadline for network latency and the client's debounced autosave. */
export const GRACE_PERIOD_MS = 30_000;

/**
 * Deadline of a test attempt in ms.
 * Computed from server-set startedAt (students cannot modify it via rules),
 * never from a stored field the student could overwrite.
 */
export function getDeadlineMs(resultData: DocumentData, testTimeLimitMin: unknown): number {
  const startedAt: number = resultData.startedAt?.toMillis?.() ?? Date.now();
  const limitMin =
    typeof testTimeLimitMin === "number" && testTimeLimitMin > 0
      ? testTimeLimitMin
      : DEFAULT_TIME_LIMIT_MIN;
  return startedAt + limitMin * 60_000;
}

/**
 * Server time of a write that landed after deadline + grace, or null.
 *
 * updateTime is assigned by Firestore and cannot be forged. logTestEvent stops
 * writing after deadline + grace, so a later updateTime means the student wrote
 * to the result directly (e.g. changed answers after time ran out).
 */
export function getLateWriteMs(resultDoc: DocumentSnapshot, deadlineMs: number): number | null {
  const updatedAt = resultDoc.updateTime?.toMillis();
  return updatedAt !== undefined && updatedAt > deadlineMs + GRACE_PERIOD_MS ? updatedAt : null;
}
