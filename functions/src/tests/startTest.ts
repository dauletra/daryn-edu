import { onCall, HttpsError } from "firebase-functions/v2/https";
import { docId, requestData } from "../validation";
import { Timestamp, type DocumentSnapshot } from "firebase-admin/firestore";
import { db } from "../firebaseAdmin";
import {
  fisherYates,
  shuffleOptions,
  finalizeAttempt,
  getSavedAnswers,
  type ShuffledQuestion,
} from "./grading";
import { computeDeadlineMs, getDeadlineMs } from "./timing";
import { pickOtherVariantAttempt, studentAttemptsInBank } from "./variants";

const CHUNK = 30;

/** gRPC status of create() on an existing document. */
const ALREADY_EXISTS = 6;

/** Device the client reported at start (audit only — the phone ban itself is client-side). */
const VALID_DEVICES = new Set(["desktop", "tablet", "phone"]);

export const startTest = onCall(
  { timeoutSeconds: 30 },
  async (request) => {
    // 1. Auth check
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Необходима авторизация");
    }

    const uid = request.auth.uid;
    const data = requestData(request);
    // docId: an id like "t1/questions/q1" would otherwise point at another document
    const testId = docId(data.testId, "testId");
    const device = data.device;

    // 2. Role check — only students
    const userDoc = await db.collection("users").doc(uid).get();
    const userData = userDoc.data();
    if (!userData || userData.role !== "student") {
      throw new HttpsError("permission-denied", "Только студенты могут проходить тесты");
    }

    // 3. Get test
    const testDoc = await db.collection("tests").doc(testId).get();
    if (!testDoc.exists) {
      throw new HttpsError("not-found", "Тест не найден");
    }
    const testData = testDoc.data()!;

    // 4. Verify test is assigned to student's class.
    // A student without a class (removed from class / class deleted) has no assigned tests.
    const classId: string | undefined = userData.classId;
    if (!classId) {
      throw new HttpsError("permission-denied", "Ученик не состоит в классе");
    }
    const classDoc = await db.collection("classes").doc(classId).get();
    if (!classDoc.data()?.assignedTests?.includes(testId)) {
      throw new HttpsError("permission-denied", "Тест не назначен вашему классу");
    }

    const resultId = `${uid}_${testId}`;
    const resultRef = db.collection("results").doc(resultId);

    // ── 5a/5b. Existing attempt: completed, resume or expire ──────────
    const continueAttempt = async (resultDoc: DocumentSnapshot) => {
      const resultData = resultDoc.data()!;
      if (resultData.status === "completed") {
        return { phase: "already_completed" as const };
      }

      const deadlineMs = getDeadlineMs(resultData, testData.timeLimit);
      const remaining = Math.ceil((deadlineMs - Date.now()) / 1000);
      // Identifies this attempt for the client's local answers backup: a reset
      // attempt gets a new startedAt, so stale local answers are not merged into it.
      const startedAtMs: number = resultData.startedAt?.toMillis?.() ?? 0;

      const questionIds: string[] = resultData.questionIds || [];
      const optionsMap: Record<string, number[]> | undefined = resultData.optionsMap;

      // Time expired — grade server-side using auto-saved answers
      if (remaining <= 0) {
        const score = await finalizeAttempt(resultRef, testData.timeLimit, null);
        if (!score) {
          // Reset by the teacher meanwhile — the student can start again
          throw new HttpsError("aborted", "Попытка была сброшена");
        }
        return { phase: "finished" as const, ...score };
      }

      // Still time left — return stored shuffledQuestions directly
      const shuffledQuestions: ShuffledQuestion[] = resultData.shuffledQuestions ?? [];

      // Backward compat: old result docs don't have shuffledQuestions
      // Fall back to re-fetch + re-apply optionsMap so old sessions still work
      if (shuffledQuestions.length === 0 && questionIds.length > 0) {
        const questions: ShuffledQuestion[] = [];
        for (let i = 0; i < questionIds.length; i += CHUNK) {
          const chunk = questionIds.slice(i, i + CHUNK);
          const snap = await db
            .collection("tests")
            .doc(testId)
            .collection("questions")
            .where("__name__", "in", chunk)
            .get();
          for (const d of snap.docs) {
            const qData = d.data();
            questions.push({ id: d.id, text: qData.text, options: qData.options });
          }
        }

        const restored = questionIds
          .map((qId) => {
            const q = questions.find((qq) => qq.id === qId);
            if (!q) return null;
            const qMap = optionsMap?.[qId];
            if (qMap) {
              return { ...q, options: qMap.map((origIdx) => q.options[origIdx]) };
            }
            return q;
          })
          .filter((q): q is ShuffledQuestion => !!q);

        return {
          phase: "testing" as const,
          resultId,
          questions: restored,
          answers: getSavedAnswers(resultData),
          remainingSeconds: remaining,
          startedAtMs,
        };
      }

      // NEW path: return stored shuffledQuestions directly — no re-mapping needed
      return {
        phase: "testing" as const,
        resultId,
        questions: shuffledQuestions,
        answers: getSavedAnswers(resultData),
        remainingSeconds: remaining,
        startedAtMs,
      };
    };

    const resultDoc = await resultRef.get();
    if (resultDoc.exists) {
      return continueAttempt(resultDoc);
    }

    // ── 5c. No result — start new test ────────────────────────────────

    // One variant per subject: a student who took another variant of this test
    // (the class was moved to this one afterwards) gets no second attempt.
    // Reads only the student's attempts in this bank (one per subject).
    if (testData.testBankId && testData.subjectId) {
      const other = pickOtherVariantAttempt(
        await studentAttemptsInBank(uid, testData.testBankId),
        { id: testId, testBankId: testData.testBankId, subjectId: testData.subjectId, classLevel: testData.classLevel }
      );
      if (other?.status === "completed") return { phase: "already_completed" as const };
      if (other) {
        throw new HttpsError("already-exists", "Начата попытка по другому варианту этого предмета");
      }
    }

    if (!testData.published) {
      throw new HttpsError("failed-precondition", "Тест не опубликован");
    }

    const allQuestionsSnap = await db
      .collection("tests")
      .doc(testId)
      .collection("questions")
      .get();

    // Voided questions are not graded, so new attempts don't get them
    const allQuestions = allQuestionsSnap.docs.filter((d) => d.data().voided !== true).map((d) => ({
      id: d.id,
      text: d.data().text as string,
      options: d.data().options as string[],
    }));

    const selected = fisherYates(allQuestions).slice(0, testData.questionCount);
    if (selected.length === 0) {
      throw new HttpsError("failed-precondition", "В тесте нет вопросов");
    }
    const questionIds = selected.map((q) => q.id);

    const optionsMap: Record<string, number[]> = {};
    const shuffledQuestions: ShuffledQuestion[] = selected.map((q) => {
      const { shuffled, map } = shuffleOptions(q.options);
      optionsMap[q.id] = map;
      return { id: q.id, text: q.text, options: shuffled };
    });

    let quarter = `${new Date().getFullYear()}-Q1`;
    let year = new Date().getFullYear();
    if (testData.testBankId) {
      const bankDoc = await db.collection("testBanks").doc(testData.testBankId).get();
      if (bankDoc.exists) {
        const bankData = bankDoc.data()!;
        quarter = `${bankData.academicYear}-Q${bankData.quarter}`;
        year = bankData.academicYear;
      }
    }

    const startedAtMs = Date.now();
    const deadlineMs = computeDeadlineMs(startedAtMs, testData.timeLimit);

    // create(), not set(): two parallel starts (two tabs/devices) must not
    // overwrite each other's shuffle — the loser resumes the winner's attempt.
    try {
      await resultRef.create({
        testId,
        studentId: uid,
        classId: classId || "",
        quarter,
        year,
        classLevel: testData.classLevel,
        subjectId: testData.subjectId,
        subject: testData.subject,
        testBankId: testData.testBankId,
        questionIds,
        shuffledQuestions,
        optionsMap,
        startedAt: Timestamp.fromMillis(startedAtMs),
        // Fixed at start; firestore.rules reject answer writes after it (+ grace)
        deadlineAt: Timestamp.fromMillis(deadlineMs),
        status: "in_progress",
        answers: [],
        wrongQuestionIds: [],
        correctCount: 0,
        score: 0,
        // Old clients don't send it — omit the field rather than store garbage
        ...(typeof device === "string" && VALID_DEVICES.has(device) ? { device } : {}),
      });
    } catch (err) {
      if ((err as { code?: unknown }).code === ALREADY_EXISTS) {
        return continueAttempt(await resultRef.get());
      }
      throw err;
    }

    // From now on the answer key of this test is in use: firestore.rules freeze
    // options/correctIndex and forbid deleting single questions (see amendQuestion).
    if (testData.inUse !== true) {
      await testDoc.ref.update({ inUse: true });
    }

    return {
      phase: "testing" as const,
      resultId,
      questions: shuffledQuestions,
      remainingSeconds: Math.ceil((deadlineMs - startedAtMs) / 1000),
      startedAtMs,
    };
  }
);
