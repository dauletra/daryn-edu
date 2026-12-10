import { onCall, HttpsError } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { getAuth } from "firebase-admin/auth";
import { FieldValue } from "firebase-admin/firestore";
import { randomInt } from "node:crypto";
import { db } from "../firebaseAdmin";
import { docId, docIds, requestData, requireRole, str } from "../validation";

/**
 * Accounts are created on the server only: the client SDK can't create Auth users
 * (self sign-up can be switched off in the console), and passwords are stored in
 * `credentials/{uid}`, readable by admins only — moderators see a password once,
 * when they create a student or reset the password.
 */

const PASSWORD_CHARS = "abcdefghijkmnpqrstuvwxyz23456789";
const MAX_STUDENTS_PER_CALL = 100;
const EMAIL = /^[a-z0-9._-]{1,64}@[a-z0-9.-]{1,64}\.[a-z]{2,24}$/;

export function generatePassword(length = 8): string {
  let s = "";
  for (let i = 0; i < length; i++) s += PASSWORD_CHARS[randomInt(PASSWORD_CHARS.length)];
  return s;
}

function email(value: unknown, field: string): string {
  const e = str(value, field, { max: 160 }).toLowerCase();
  if (!EMAIL.test(e)) throw new HttpsError("invalid-argument", `${field}: email қате`);
  return e;
}

function password(value: unknown): string {
  return str(value, "password", { min: 6, max: 64 });
}

function credentialsRef(uid: string) {
  return db.collection("credentials").doc(uid);
}

function isEmailTaken(err: unknown): boolean {
  return (err as { code?: string })?.code === "auth/email-already-exists";
}

/** Auth user; on a taken email (a namesake, a deleted student) retries once with a suffix. */
async function createAuthUser(
  mail: string,
  pass: string,
  name: string,
  allowSuffix: boolean
): Promise<{ uid: string; email: string }> {
  try {
    const u = await getAuth().createUser({ email: mail, password: pass, displayName: name });
    return { uid: u.uid, email: mail };
  } catch (err) {
    if (!allowSuffix || !isEmailTaken(err)) throw err;
    const suffix = generatePassword(4);
    const alt = mail.replace("@", `.${suffix}@`);
    const u = await getAuth().createUser({ email: alt, password: pass, displayName: name });
    return { uid: u.uid, email: alt };
  }
}

/** Students of one class; names, emails and passwords are prepared by the client. */
export const createStudents = onCall(
  { timeoutSeconds: 300, maxInstances: 5 },
  async (request) => {
    const { uid: callerUid } = await requireRole(request, ["admin", "moderator"]);
    const data = requestData(request);
    const classId = docId(data.classId, "classId");
    const raw = data.students;
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_STUDENTS_PER_CALL) {
      throw new HttpsError("invalid-argument", `students: 1–${MAX_STUDENTS_PER_CALL}`);
    }
    const students = raw.map((s: Record<string, unknown>) => ({
      name: str(s?.name, "name", { max: 120 }).replace(/\s+/g, " "),
      email: email(s?.email, "email"),
      password: password(s?.password),
    }));

    const classRef = db.collection("classes").doc(classId);
    const cls = (await classRef.get()).data();
    if (!cls) throw new HttpsError("not-found", "Сынып табылмады");
    if (cls.archived) throw new HttpsError("failed-precondition", "Сынып мұрағатта");

    const created: { uid: string; name: string; email: string; password: string }[] = [];
    const errors: string[] = [];
    for (const s of students) {
      try {
        const { uid, email: actual } = await createAuthUser(s.email, s.password, s.name, true);
        const batch = db.batch();
        batch.set(db.collection("users").doc(uid), {
          name: s.name,
          email: actual,
          role: "student",
          classId,
          createdAt: FieldValue.serverTimestamp(),
        });
        batch.set(credentialsRef(uid), {
          password: s.password,
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: callerUid,
        });
        await batch.commit();
        created.push({ uid, name: s.name, email: actual, password: s.password });
      } catch (err) {
        logger.error(`createStudents: ${s.email}`, err);
        errors.push(`${s.name}: ${isEmailTaken(err) ? "email бос емес" : "қате"}`);
      }
    }

    if (created.length > 0) {
      await classRef.update({ studentIds: FieldValue.arrayUnion(...created.map((c) => c.uid)) });
    }
    return { created, errors };
  }
);

export const createModerator = onCall(
  { timeoutSeconds: 30, maxInstances: 2 },
  async (request) => {
    await requireRole(request, ["admin"]);
    const data = requestData(request);
    const name = str(data.name, "name", { max: 120 });
    const mail = email(data.email, "email");
    const pass = password(data.password);

    let uid: string;
    try {
      ({ uid } = await createAuthUser(mail, pass, name, false));
    } catch (err) {
      if (isEmailTaken(err)) throw new HttpsError("already-exists", "Бұл email тіркелген");
      throw err;
    }
    await db.collection("users").doc(uid).set({
      name,
      email: mail,
      role: "moderator",
      createdAt: FieldValue.serverTimestamp(),
    });
    return { uid };
  }
);

/** New password for a student; returned once and kept for admins in credentials/{uid}. */
export const resetStudentPassword = onCall(
  { timeoutSeconds: 30, maxInstances: 5 },
  async (request) => {
    const { uid: callerUid } = await requireRole(request, ["admin", "moderator"]);
    const uid = docId(requestData(request).uid, "uid");
    const target = (await db.collection("users").doc(uid).get()).data();
    if (target?.role !== "student") throw new HttpsError("not-found", "Оқушы табылмады");

    const pass = generatePassword();
    await getAuth().updateUser(uid, { password: pass });
    await credentialsRef(uid).set({
      password: pass,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: callerUid,
    });
    return { password: pass };
  }
);

/**
 * Deletes students with their results, credentials and class membership.
 * Server-side: rules let moderators delete results of their own tests only,
 * a student's results span every author's tests. The Auth account goes with
 * the profile (onUserDeleted).
 */
export const deleteStudents = onCall(
  { timeoutSeconds: 300, maxInstances: 2 },
  async (request) => {
    await requireRole(request, ["admin", "moderator"]);
    const uids = docIds(requestData(request).uids, "uids", 500);

    const profiles = await db.getAll(...uids.map((u) => db.collection("users").doc(u)));
    const students = profiles.filter((p) => p.data()?.role === "student").map((p) => p.id);

    let deleted = 0;
    for (const uid of students) {
      const results = await db.collection("results").where("studentId", "==", uid).get();
      const classes = await db.collection("classes").where("studentIds", "array-contains", uid).get();
      const refs = [
        ...results.docs.map((d) => d.ref),
        credentialsRef(uid),
        db.collection("users").doc(uid),
      ];
      for (let i = 0; i < refs.length; i += 400) {
        const batch = db.batch();
        if (i === 0) {
          classes.docs.forEach((c) => batch.update(c.ref, { studentIds: FieldValue.arrayRemove(uid) }));
        }
        refs.slice(i, i + 400).forEach((r) => batch.delete(r));
        await batch.commit();
      }
      deleted++;
    }
    return { deleted };
  }
);
