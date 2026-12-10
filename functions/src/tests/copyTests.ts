import { onCall, HttpsError } from "firebase-functions/v2/https";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../firebaseAdmin";

const MAX_TESTS = 50;
const BATCH_LIMIT = 450;

interface TestDoc {
  testBankId: string;
  classLevel: number;
  subjectId: string;
  subject: string;
  language: string;
  variantNumber: number;
  [key: string]: unknown;
}

// Same format as generateTestTitle in src/utils/testTitle.ts
function generateTestTitle(t: { subject: string; classLevel: number; variantNumber: number }): string {
  return `${t.subject} - ${t.classLevel} сын. - Нұсқа ${t.variantNumber}`;
}

function variantKey(t: { subjectId: string; classLevel: number; language: string }): string {
  return `${t.subjectId}|${t.classLevel}|${t.language}`;
}

/**
 * Copies tests (with questions) into another test bank (admin only).
 *
 * Runs on the server because Security Rules allow writing questions only to the
 * test author; the copy keeps the original author so the moderator can edit it.
 * Copies are drafts without share access. If the target bank already has the same
 * subject/class/language/variant, the copy gets the next free variant number.
 */
export const copyTests = onCall(
  { timeoutSeconds: 120 },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError("unauthenticated", "Авторизация қажет");
    }
    const role = (await db.collection("users").doc(uid).get()).data()?.role;
    if (role !== "admin") {
      throw new HttpsError("permission-denied", "Тесттерді тек әкімші көшіре алады");
    }

    const { testIds: rawIds, targetBankId } = (request.data ?? {}) as {
      testIds?: unknown;
      targetBankId?: unknown;
    };
    if (typeof targetBankId !== "string" || !targetBankId) {
      throw new HttpsError("invalid-argument", "Мақсатты банк көрсетілмеген");
    }
    if (
      !Array.isArray(rawIds) || rawIds.length === 0 || rawIds.length > MAX_TESTS ||
      !rawIds.every((id) => typeof id === "string" && id)
    ) {
      throw new HttpsError("invalid-argument", `1-ден ${MAX_TESTS}-ге дейін тест таңдаңыз`);
    }
    const testIds = [...new Set(rawIds as string[])];

    const bankSnap = await db.collection("testBanks").doc(targetBankId).get();
    if (!bankSnap.exists) {
      throw new HttpsError("not-found", "Мақсатты банк табылмады");
    }

    const sourceSnaps = await db.getAll(...testIds.map((id) => db.collection("tests").doc(id)));
    for (const snap of sourceSnaps) {
      if (!snap.exists) {
        throw new HttpsError("not-found", "Тест табылмады");
      }
      if ((snap.data() as TestDoc).testBankId === targetBankId) {
        throw new HttpsError("failed-precondition", "Тест бұрыннан осы банкте");
      }
    }

    // Variant numbers already taken in the target bank, per subject/class/language
    const targetSnap = await db.collection("tests").where("testBankId", "==", targetBankId).get();
    const usedVariants = new Map<string, Set<number>>();
    const takeVariant = (t: TestDoc, variant: number) => {
      const key = variantKey(t);
      if (!usedVariants.has(key)) usedVariants.set(key, new Set());
      usedVariants.get(key)!.add(variant);
    };
    for (const d of targetSnap.docs) {
      const t = d.data() as TestDoc;
      takeVariant(t, t.variantNumber);
    }

    let copied = 0;
    let renumbered = 0;
    const failed: string[] = [];

    for (const snap of sourceSnaps) {
      const source = snap.data() as TestDoc;
      const used = usedVariants.get(variantKey(source)) ?? new Set<number>();
      let variantNumber = source.variantNumber;
      if (used.has(variantNumber)) {
        variantNumber = 1;
        while (used.has(variantNumber)) variantNumber++;
      }

      try {
        const questionsSnap = await snap.ref.collection("questions").get();
        const newRef = db.collection("tests").doc();

        // Questions go first, the test doc in the last batch: an interrupted copy
        // never shows up as a test with missing questions.
        const questionDocs = questionsSnap.docs;
        for (let i = 0; i < questionDocs.length; i += BATCH_LIMIT) {
          const batch = db.batch();
          for (const q of questionDocs.slice(i, i + BATCH_LIMIT)) {
            const { text, options, correctIndex, voided } = q.data();
            batch.set(newRef.collection("questions").doc(), {
              text,
              options,
              correctIndex,
              // A voided question stays voided in the copy until the author restores it
              ...(voided === true && { voided: true }),
              createdAt: q.data().createdAt ?? FieldValue.serverTimestamp(),
            });
          }
          await batch.commit();
        }

        // inUse belongs to the source: nobody has taken the copy yet
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { shareToken, createdAt, inUse, ...rest } = source;
        await newRef.set({
          ...rest,
          testBankId: targetBankId,
          variantNumber,
          title: generateTestTitle({ ...source, variantNumber }),
          published: false,
          copiedFrom: snap.id,
          createdAt: FieldValue.serverTimestamp(),
        });

        takeVariant(source, variantNumber);
        copied++;
        if (variantNumber !== source.variantNumber) renumbered++;
      } catch (err) {
        console.error(`copyTests: failed to copy ${snap.id}`, err);
        failed.push(snap.id);
      }
    }

    return { copied, renumbered, failed };
  }
);
