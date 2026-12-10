import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions";
import { db } from "../firebaseAdmin";
import { finalizeAttempt } from "../tests/grading";
import { GRACE_PERIOD_MS, getDeadlineMs } from "../tests/timing";
import { backfillTestsInUseOnce } from "./backfillTestsInUse";
import { migratePlainPasswordsOnce } from "./migratePlainPasswords";

/** Keeps one run well within the timeout; any rest is picked up the next night. */
const MAX_PER_RUN = 500;
/** Extra margin past deadline + grace, so a slow final submit is never raced. */
const SAFETY_MARGIN_MS = 10 * 60_000;

export interface FinalizeAbandonedResult {
  /** In-progress attempts looked at. */
  checked: number;
  /** Expired attempts graded now. */
  finalized: number;
}

/**
 * Grades attempts the student abandoned (closed the tab and never came back):
 * without this they stay `in_progress` forever and reports show the student as
 * not having taken the test. Graded from auto-saved answers, exactly like
 * startTest does when such a student returns after the deadline.
 *
 * Cost per run: one read per in-progress attempt + one per test + answer keys
 * of the expired ones; one write per finalized attempt.
 */
export async function finalizeAbandonedAttempts(nowMs = Date.now()): Promise<FinalizeAbandonedResult> {
  const snap = await db
    .collection("results")
    .where("status", "==", "in_progress")
    .limit(MAX_PER_RUN)
    .get();

  const timeLimits = new Map<string, unknown>();
  let finalized = 0;

  for (const doc of snap.docs) {
    const data = doc.data();
    const testId: string = data.testId;
    if (!timeLimits.has(testId)) {
      const testDoc = await db.collection("tests").doc(testId).get();
      timeLimits.set(testId, testDoc.data()?.timeLimit);
    }
    const timeLimit = timeLimits.get(testId);

    if (nowMs <= getDeadlineMs(data, timeLimit) + GRACE_PERIOD_MS + SAFETY_MARGIN_MS) {
      continue; // still running (or just finished and may be submitting)
    }

    try {
      // Transactional: if the student submits at the same moment, it's graded once
      if (await finalizeAttempt(doc.ref, timeLimit, null)) finalized++;
    } catch (err) {
      logger.error(`finalizeAbandoned: failed for ${doc.id}`, err);
    }
  }

  return { checked: snap.size, finalized };
}

export const finalizeAbandoned = onSchedule(
  {
    schedule: "every day 03:00",
    timeZone: "Asia/Almaty",
    timeoutSeconds: 540,
    memory: "512MiB",
  },
  async () => {
    // One-time: tests taken before `inUse` existed (no-op after the first run)
    try {
      const backfill = await backfillTestsInUseOnce();
      if (backfill) logger.info("backfillTestsInUse", backfill);
    } catch (err) {
      logger.error("backfillTestsInUse failed (retried next night)", err);
    }
    // One-time: student passwords from users/{uid} into admin-only credentials/{uid}
    try {
      const moved = await migratePlainPasswordsOnce();
      if (moved) logger.info("migratePlainPasswords", moved);
    } catch (err) {
      logger.error("migratePlainPasswords failed (retried next night)", err);
    }

    const result = await finalizeAbandonedAttempts();
    logger.info("finalizeAbandoned", result);
  }
);
