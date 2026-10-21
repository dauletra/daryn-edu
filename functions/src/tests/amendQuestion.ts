import { onCall, HttpsError } from "firebase-functions/v2/https";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { db } from "../firebaseAdmin";
import { getSavedAnswers, scoreAnswers, toQuestionKey, type QuestionKey } from "./grading";

const BATCH_LIMIT = 450;

type AmendAction = "setCorrect" | "void" | "restore";

/**
 * Fixes a question of a test that students may already be taking (admin, or the
 * moderator who authored the test while its bank is open):
 * - setCorrect — new correct answer (mistake in the answer key);
 * - void — the question is excluded from grading and from the total;
 * - restore — undo void.
 *
 * Works on published tests: no need to unpublish (which hides the test from students).
 * Completed results containing the question are regraded from their saved answers.
 * In-progress attempts need nothing: submitTest grades against the current key.
 * Every change is appended to the question's `amendments` audit log.
 */
export const amendQuestion = onCall(
  { timeoutSeconds: 120 },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError("unauthenticated", "Авторизация қажет");
    }

    const { testId, questionId, action, correctIndex } = (request.data ?? {}) as {
      testId?: unknown;
      questionId?: unknown;
      action?: unknown;
      correctIndex?: unknown;
    };
    if (typeof testId !== "string" || !testId || typeof questionId !== "string" || !questionId) {
      throw new HttpsError("invalid-argument", "testId және questionId міндетті");
    }
    if (action !== "setCorrect" && action !== "void" && action !== "restore") {
      throw new HttpsError("invalid-argument", "Белгісіз әрекет");
    }

    const testRef = db.collection("tests").doc(testId);
    const [userSnap, testSnap] = await Promise.all([
      db.collection("users").doc(uid).get(),
      testRef.get(),
    ]);
    if (!testSnap.exists) {
      throw new HttpsError("not-found", "Тест табылмады");
    }
    const user = userSnap.data();
    const test = testSnap.data()!;

    // Same rights as editing the test: admin, or the author while the bank is open
    if (user?.role !== "admin") {
      if (user?.role !== "moderator" || user.disabled === true || test.createdBy !== uid) {
        throw new HttpsError("permission-denied", "Бұл тестті өзгертуге құқығыңыз жоқ");
      }
      const bank = test.testBankId
        ? (await db.collection("testBanks").doc(test.testBankId).get()).data()
        : undefined;
      if (bank?.locked === true) {
        throw new HttpsError("failed-precondition", "Тест банкі әкімші тарапынан жабылған");
      }
    }

    // All questions of the test: needed for regrading and the active-question count
    const questionsSnap = await testRef.collection("questions").get();
    const questionDoc = questionsSnap.docs.find((d) => d.id === questionId);
    if (!questionDoc) {
      throw new HttpsError("not-found", "Сұрақ табылмады");
    }
    const question = questionDoc.data();

    const at = Timestamp.now();
    const newKey = toQuestionKey(question);
    let update: Record<string, unknown>;
    let audit: Record<string, unknown>;

    switch (action as AmendAction) {
      case "setCorrect": {
        const options: unknown[] = Array.isArray(question.options) ? question.options : [];
        if (
          typeof correctIndex !== "number" || !Number.isInteger(correctIndex) ||
          correctIndex < 0 || correctIndex >= options.length
        ) {
          throw new HttpsError("invalid-argument", "Дұрыс жауап нөмірі қате");
        }
        if (correctIndex === question.correctIndex) {
          throw new HttpsError("failed-precondition", "Бұл жауап қазірдің өзінде дұрыс деп белгіленген");
        }
        newKey.correctIndex = correctIndex;
        update = { correctIndex };
        audit = { action, by: uid, at, from: question.correctIndex, to: correctIndex };
        break;
      }
      case "void":
        if (question.voided === true) {
          throw new HttpsError("failed-precondition", "Сұрақ қазірдің өзінде есептен шығарылған");
        }
        newKey.voided = true;
        update = { voided: true };
        audit = { action, by: uid, at };
        break;
      case "restore":
        if (question.voided !== true) {
          throw new HttpsError("failed-precondition", "Сұрақ есептен шығарылмаған");
        }
        newKey.voided = false;
        update = { voided: FieldValue.delete() };
        audit = { action, by: uid, at };
        break;
    }

    // Key first: an attempt submitted from now on is graded against it
    await questionDoc.ref.update({ ...update, amendments: FieldValue.arrayUnion(audit) });

    const keys = new Map<string, QuestionKey>();
    for (const d of questionsSnap.docs) {
      keys.set(d.id, toQuestionKey(d.data()));
    }
    keys.set(questionId, newKey);

    const resultsSnap = await db.collection("results").where("testId", "==", testId).get();
    const affected = resultsSnap.docs.filter((d) => {
      const ids: unknown = d.data().questionIds;
      return Array.isArray(ids) && ids.includes(questionId);
    });

    let regraded = 0;
    let pending = 0;
    let batch = db.batch();
    let inBatch = 0;
    for (const resultDoc of affected) {
      const data = resultDoc.data();
      if (data.status !== "completed") {
        pending++;
        continue;
      }
      const { correctCount, score, total, wrongQuestionIds, gradedAnswers } = scoreAnswers(
        data.questionIds,
        getSavedAnswers(data),
        data.optionsMap,
        keys
      );
      batch.update(resultDoc.ref, {
        answers: gradedAnswers,
        correctCount,
        score,
        total,
        wrongQuestionIds,
        regradedAt: at,
      });
      regraded++;
      if (++inBatch >= BATCH_LIMIT) {
        await batch.commit();
        batch = db.batch();
        inBatch = 0;
      }
    }
    if (inBatch > 0) await batch.commit();

    const activeQuestions = [...keys.values()].filter((k) => !k.voided).length;

    return { regraded, pending, activeQuestions };
  }
);
