import { onCall } from "firebase-functions/v2/https";
import { db } from "../firebaseAdmin";
import { docIds, requestData, requireRole } from "../validation";
import { getStoredScore } from "./grading";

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
 * Cost: one read per test (same as reading the results directly).
 */
export const getMyResults = onCall(
  { timeoutSeconds: 15, maxInstances: 10 },
  async (request): Promise<MyResult[]> => {
    const { uid } = await requireRole(request, ["student"]);
    const testIds = docIds(requestData(request).testIds, "testIds", MAX_TESTS);

    const refs = testIds.map((testId) => db.collection("results").doc(`${uid}_${testId}`));
    const snaps = await db.getAll(...refs);

    const out: MyResult[] = [];
    snaps.forEach((snap, i) => {
      const data = snap.data();
      if (!data || data.studentId !== uid) return;
      if (data.status === "completed") {
        out.push({ testId: testIds[i], status: "completed", ...getStoredScore(data) });
      } else {
        out.push({ testId: testIds[i], status: "in_progress" });
      }
    });
    return out;
  }
);
