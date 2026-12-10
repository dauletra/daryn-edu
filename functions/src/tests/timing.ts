import type { DocumentData, DocumentSnapshot } from "firebase-admin/firestore";

/** Fallback for legacy tests without timeLimit. */
export const DEFAULT_TIME_LIMIT_MIN = 40;

/**
 * Slack after the deadline for network latency of the final submit.
 * Must match the duration in firestore.rules (results update: deadlineAt + 30s).
 */
export const GRACE_PERIOD_MS = 30_000;

/** Deadline of an attempt that starts now. Stored as `deadlineAt` in the result. */
export function computeDeadlineMs(startedAtMs: number, testTimeLimitMin: unknown): number {
  const limitMin =
    typeof testTimeLimitMin === "number" && testTimeLimitMin > 0
      ? testTimeLimitMin
      : DEFAULT_TIME_LIMIT_MIN;
  return startedAtMs + limitMin * 60_000;
}

/**
 * Deadline of a test attempt in ms. Server-set fields only (rules let students
 * write nothing but `answers`).
 *
 * `deadlineAt` is fixed when the attempt starts, so editing the test's time limit
 * doesn't move the deadline of attempts already running. Results started before
 * deadlineAt existed fall back to startedAt + the test's current time limit.
 */
export function getDeadlineMs(resultData: DocumentData, testTimeLimitMin: unknown): number {
  const stored: number | undefined = resultData.deadlineAt?.toMillis?.();
  if (stored !== undefined) return stored;
  const startedAt: number = resultData.startedAt?.toMillis?.() ?? Date.now();
  return computeDeadlineMs(startedAt, testTimeLimitMin);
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
