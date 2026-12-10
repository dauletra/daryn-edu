import { onCall, HttpsError } from "firebase-functions/v2/https";
import { db } from "../firebaseAdmin";
import { finalizeAttempt, getStoredScore, type AnswerInput } from "./grading";

/** More answers than any test can have: protects the result doc from junk. */
const MAX_ANSWERS = 500;

function parseAnswers(raw: unknown): AnswerInput[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_ANSWERS) return null;
  const answers: AnswerInput[] = [];
  for (const a of raw) {
    if (
      !a || typeof a !== "object" ||
      typeof a.questionId !== "string" ||
      typeof a.selectedIndex !== "number" || !Number.isInteger(a.selectedIndex) ||
      a.selectedIndex < -1 || a.selectedIndex > 20
    ) {
      return null;
    }
    answers.push({ questionId: a.questionId, selectedIndex: a.selectedIndex });
  }
  return answers;
}

export const submitTest = onCall(
  { timeoutSeconds: 30 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Необходима авторизация");
    }

    const uid = request.auth.uid;
    const { resultId, answers: rawAnswers } = (request.data ?? {}) as {
      resultId?: unknown;
      answers?: unknown;
    };
    const answers = parseAnswers(rawAnswers);

    if (typeof resultId !== "string" || !resultId || answers === null) {
      throw new HttpsError("invalid-argument", "resultId и answers обязательны");
    }

    const resultRef = db.collection("results").doc(resultId);
    const resultDoc = await resultRef.get();
    if (!resultDoc.exists) {
      throw new HttpsError("not-found", "Результат не найден");
    }

    const resultData = resultDoc.data()!;

    if (resultData.studentId !== uid) {
      throw new HttpsError("permission-denied", "Результат не принадлежит вам");
    }

    // Idempotent: a retry after a lost response (the first call already graded)
    // gets the stored result instead of an error, so the student isn't stuck.
    if (resultData.status === "completed") {
      return getStoredScore(resultData);
    }

    // Within deadline + grace the answers sent here are graded; past it — the
    // auto-saved ones. The transaction inside makes a parallel submit grade once.
    const testDoc = await db.collection("tests").doc(resultData.testId).get();
    const score = await finalizeAttempt(resultRef, testDoc.data()?.timeLimit, answers);
    if (!score) {
      // Reset by the teacher between the read above and the transaction
      throw new HttpsError("not-found", "Результат не найден");
    }
    return score;
  }
);
