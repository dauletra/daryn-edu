import { db } from "../firebaseAdmin";
import type { AttemptLike } from "./variantRule";

export { pickOtherVariantAttempt, type VariantKey } from "./variantRule";

/**
 * The student's attempts in a bank: a handful of documents (one per subject),
 * Two equality filters: served by merging single-field indexes, no composite index needed.
 */
export async function studentAttemptsInBank(uid: string, testBankId: string) {
  const snap = await db
    .collection("results")
    .where("studentId", "==", uid)
    .where("testBankId", "==", testBankId)
    .get();
  return snap.docs.map((d) => ({ ...(d.data() as AttemptLike & Record<string, unknown>), id: d.id }));
}
