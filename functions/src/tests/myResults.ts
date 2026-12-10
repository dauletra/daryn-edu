import { onCall } from "firebase-functions/v2/https";
import { db } from "../firebaseAdmin";
import { docIds, requestData, requireRole } from "../validation";
import { getStoredScore } from "./grading";
import { pickOtherVariantAttempt, studentAttemptsInBank } from "./variants";

/** More than a class is ever assigned at once. */
const MAX_TESTS = 200;

export interface MyResult {
  testId: string;
  status: "in_progress" | "completed";
  /** Completed attempts only. */
  score?: number;
  correctCount?: number;
  total?: number;
}

/**
 * Status and score of the student's attempts at the given tests.
 *
 * Students can't read results/{id} through rules: a completed result holds the
 * graded answers (which picks were right) and the question texts — an answer key
 * for classmates who take the test later. Only the score leaves the server.
 *
 * A test with no attempt of its own takes the status of the student's attempt at another
 * variant of it (same bank, subject, class level): the class was moved to this variant
 * afterwards, and startTest won't open a second attempt. Students don't see variant
 * numbers: for them it is simply the subject, done or under way.
 *
 * Cost: one read per test, plus for tests without an attempt their test documents and
 * the student's attempts in their bank (a few documents).
 */
export const getMyResults = onCall(
  { timeoutSeconds: 15, maxInstances: 10 },
  async (request): Promise<MyResult[]> => {
    const { uid } = await requireRole(request, ["student"]);
    const testIds = docIds(requestData(request).testIds, "testIds", MAX_TESTS);

    const refs = testIds.map((testId) => db.collection("results").doc(`${uid}_${testId}`));
    const snaps = await db.getAll(...refs);

    const out: MyResult[] = [];
    const withoutAttempt: string[] = [];
    snaps.forEach((snap, i) => {
      const data = snap.data();
      if (!data || data.studentId !== uid) {
        withoutAttempt.push(testIds[i]);
        return;
      }
      if (data.status === "completed") {
        out.push({ testId: testIds[i], status: "completed", ...getStoredScore(data) });
      } else {
        out.push({ testId: testIds[i], status: "in_progress" });
      }
    });

    if (withoutAttempt.length > 0) {
      const tests = await db.getAll(...withoutAttempt.map((id) => db.collection("tests").doc(id)));
      const attemptsByBank = new Map<string, Awaited<ReturnType<typeof studentAttemptsInBank>>>();
      for (const t of tests) {
        const test = t.data();
        if (!test?.testBankId || !test.subjectId) continue;
        if (!attemptsByBank.has(test.testBankId)) {
          attemptsByBank.set(test.testBankId, await studentAttemptsInBank(uid, test.testBankId));
        }
        const other = pickOtherVariantAttempt(attemptsByBank.get(test.testBankId)!, {
          id: t.id, testBankId: test.testBankId, subjectId: test.subjectId, classLevel: test.classLevel,
        });
        if (other?.status === "completed") {
          out.push({ testId: t.id, status: "completed", ...getStoredScore(other) });
        } else if (other) {
          // Started another variant and the class was moved meanwhile: not "not started";
          // startTest explains, and the attempt is closed at its deadline.
          out.push({ testId: t.id, status: "in_progress" });
        }
      }
    }
    return out;
  }
);
