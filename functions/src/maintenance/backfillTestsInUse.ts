import { FieldValue } from "firebase-admin/firestore";
import { db } from "../firebaseAdmin";

/** Server-only marker doc (no client rules match `system/*`). */
const MIGRATIONS_DOC = "system/migrations";
const MIGRATION_KEY = "testsInUseBackfilled";
/** Parallel per-test result lookups. */
const CONCURRENCY = 20;

export interface BackfillInUseResult {
  /** Tests looked at. */
  checked: number;
  /** Tests marked inUse now. */
  marked: number;
}

/**
 * Marks tests that already have results (taken before startTest began setting
 * `inUse`) so firestore.rules freeze their answer key too.
 *
 * Cost: one read per test + one per test without inUse (a `limit(1)` query
 * reads at least one document's worth); one write per marked test.
 */
export async function backfillTestsInUse(): Promise<BackfillInUseResult> {
  const testsSnap = await db.collection("tests").get();
  const candidates = testsSnap.docs.filter((d) => d.data().inUse !== true);

  const toMark: FirebaseFirestore.DocumentReference[] = [];
  for (let i = 0; i < candidates.length; i += CONCURRENCY) {
    const chunk = candidates.slice(i, i + CONCURRENCY);
    const used = await Promise.all(
      chunk.map(async (d) => {
        const r = await db.collection("results").where("testId", "==", d.id).limit(1).get();
        return !r.empty;
      })
    );
    chunk.forEach((d, j) => { if (used[j]) toMark.push(d.ref); });
  }

  for (let i = 0; i < toMark.length; i += 500) {
    const batch = db.batch();
    toMark.slice(i, i + 500).forEach((ref) => batch.update(ref, { inUse: true }));
    await batch.commit();
  }

  return { checked: testsSnap.size, marked: toMark.length };
}

/**
 * Runs backfillTestsInUse once per project: the first call after the deploy does
 * the work and records it; later calls cost one read.
 * Returns null when it has already been done.
 */
export async function backfillTestsInUseOnce(): Promise<BackfillInUseResult | null> {
  const markerRef = db.doc(MIGRATIONS_DOC);
  const marker = await markerRef.get();
  if (marker.data()?.[MIGRATION_KEY]) return null;

  const result = await backfillTestsInUse();
  await markerRef.set(
    { [MIGRATION_KEY]: FieldValue.serverTimestamp(), [`${MIGRATION_KEY}Result`]: result },
    { merge: true }
  );
  return result;
}
