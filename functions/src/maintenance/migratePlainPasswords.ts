import { FieldValue } from "firebase-admin/firestore";
import { db } from "../firebaseAdmin";

const MIGRATIONS_DOC = "system/migrations";
const MIGRATION_KEY = "plainPasswordsMoved";

/**
 * Moves `users/{uid}.plainPassword` (readable by every moderator) into
 * `credentials/{uid}` (admins only) and deletes the field.
 * An existing credentials doc (a newer reset) is not overwritten.
 *
 * Cost: one read per student + one per student with a password; two writes each.
 */
export async function migratePlainPasswords(): Promise<{ moved: number }> {
  const students = await db.collection("users").where("role", "==", "student").get();
  const withPassword = students.docs.filter((d) => typeof d.data().plainPassword === "string");

  let moved = 0;
  for (let i = 0; i < withPassword.length; i += 200) {
    const chunk = withPassword.slice(i, i + 200);
    const existing = await db.getAll(...chunk.map((d) => db.collection("credentials").doc(d.id)));
    const batch = db.batch();
    chunk.forEach((d, j) => {
      if (!existing[j].exists) {
        batch.set(existing[j].ref, {
          password: d.data().plainPassword,
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: "migration",
        });
      }
      batch.update(d.ref, { plainPassword: FieldValue.delete() });
    });
    await batch.commit();
    moved += chunk.length;
  }
  return { moved };
}

/** Runs once per project (marker in system/migrations); later calls cost one read. */
export async function migratePlainPasswordsOnce(): Promise<{ moved: number } | null> {
  const markerRef = db.doc(MIGRATIONS_DOC);
  if ((await markerRef.get()).data()?.[MIGRATION_KEY]) return null;
  const result = await migratePlainPasswords();
  await markerRef.set(
    { [MIGRATION_KEY]: FieldValue.serverTimestamp(), [`${MIGRATION_KEY}Result`]: result },
    { merge: true }
  );
  return result;
}
