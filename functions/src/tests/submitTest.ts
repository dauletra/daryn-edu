import { onCall, HttpsError } from "firebase-functions/v2/https";
import { db } from "../firebaseAdmin";
import { completeResult, getSavedAnswers } from "./grading";
import { GRACE_PERIOD_MS, getDeadlineMs, getLateWriteMs } from "./timing";

export const submitTest = onCall(
  { timeoutSeconds: 30 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Необходима авторизация");
    }

    const uid = request.auth.uid;
    const { resultId, answers } = request.data as {
      resultId: string;
      answers: { questionId: string; selectedIndex: number }[];
    };

    if (!resultId || !Array.isArray(answers)) {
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

    if (resultData.status === "completed") {
      throw new HttpsError("failed-precondition", "Тест уже завершён");
    }

    // Within deadline + grace → grade answers sent by the client.
    // Past it → grade auto-saved answers; flag if they were written after the deadline.
    const testDoc = await db.collection("tests").doc(resultData.testId).get();
    const deadlineMs = getDeadlineMs(resultData, testDoc.data()?.timeLimit);
    const isWithinTime = Date.now() <= deadlineMs + GRACE_PERIOD_MS;

    const { score, correctCount, total } = isWithinTime
      ? await completeResult(resultRef, resultData, answers, null)
      : await completeResult(
          resultRef,
          resultData,
          getSavedAnswers(resultData),
          getLateWriteMs(resultDoc, deadlineMs)
        );

    return { score, correctCount, total };
  }
);
