import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getAuth } from "firebase-admin/auth";
import type { BulkWriter, DocumentReference } from "firebase-admin/firestore";
import { db } from "../firebaseAdmin";

type ClassAction = "promote" | "graduate" | "archive";

interface ClassPlan {
  classId: string;
  action: ClassAction;
  /** Name of the next-year class, required for "promote". */
  newName?: string;
}

const ACTIONS: ClassAction[] = ["promote", "graduate", "archive"];
const MAX_NAME_LENGTH = 50;
const AUTH_CONCURRENCY = 10;

/**
 * Academic-year transition (admin only, once a year).
 *
 * - promote: creates the next-year class (level + 1, same students) and moves
 *   students to it; the old class is archived with its roster frozen, so results
 *   and reports of the past year keep pointing to it.
 * - graduate: archives the class, marks students graduated and disables their login.
 *   Accounts and results are kept.
 * - archive: archives the class; students are left without a class (fix manually).
 *
 * Safe to re-run after a partial failure: new classes get deterministic IDs and
 * old classes are archived last, so an interrupted run leaves them active.
 */
export const promoteAcademicYear = onCall(
  { timeoutSeconds: 300, memory: "512MiB" },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError("unauthenticated", "Авторизация қажет");
    }
    const role = (await db.collection("users").doc(uid).get()).data()?.role;
    if (role !== "admin") {
      throw new HttpsError("permission-denied", "Оқу жылын тек әкімші ауыстыра алады");
    }

    const { fromYear, classes: rawPlans } = (request.data ?? {}) as {
      fromYear?: unknown;
      classes?: unknown;
    };
    if (typeof fromYear !== "number" || !Number.isInteger(fromYear) || fromYear < 2000 || fromYear > 2100) {
      throw new HttpsError("invalid-argument", "Оқу жылы дұрыс емес");
    }
    if (!Array.isArray(rawPlans) || rawPlans.length === 0 || rawPlans.length > 500) {
      throw new HttpsError("invalid-argument", "Сыныптар тізімі бос");
    }
    const plans = rawPlans as ClassPlan[];
    const seen = new Set<string>();
    for (const p of plans) {
      if (!p || typeof p.classId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(p.classId) || seen.has(p.classId) || !ACTIONS.includes(p.action)) {
        throw new HttpsError("invalid-argument", "Сыныптар тізімі дұрыс емес");
      }
      seen.add(p.classId);
      if (p.action === "promote") {
        const name = typeof p.newName === "string" ? p.newName.trim() : "";
        if (!name || name.length > MAX_NAME_LENGTH) {
          throw new HttpsError("invalid-argument", "Жаңа сынып атауын енгізіңіз");
        }
        p.newName = name;
      }
    }
    const toYear = fromYear + 1;

    // Validate every class before writing anything
    const snaps = await db.getAll(...plans.map((p) => db.collection("classes").doc(p.classId)));
    for (const [i, snap] of snaps.entries()) {
      const data = snap.data();
      if (!snap.exists || !data) {
        throw new HttpsError("not-found", "Сынып табылмады");
      }
      if (data.archived === true) {
        throw new HttpsError("failed-precondition", `«${data.name}» сыныбы бұрыннан мұрағатта`);
      }
      if (data.academicYear !== undefined && data.academicYear !== fromYear) {
        throw new HttpsError("failed-precondition", `«${data.name}» сыныбы ${fromYear}–${toYear} оқу жылына жатпайды`);
      }
      if (plans[i].action === "promote" && !(Number.isInteger(data.classLevel) && data.classLevel >= 7 && data.classLevel <= 10)) {
        throw new HttpsError("failed-precondition", `«${data.name}» сыныбын көшіру үшін 7–10 параллель керек`);
      }
    }

    let failedWrites = 0;
    const writer = db.bulkWriter();
    // A missing user (deleted, still listed in studentIds) must not stop the transition
    const update = (w: BulkWriter, ref: DocumentReference, data: Record<string, unknown>) => {
      w.update(ref, data).catch((err: unknown) => {
        failedWrites++;
        console.warn("promoteAcademicYear: write failed", ref.path, err);
      });
    };

    // Phase 1: next-year classes and student moves
    const graduateIds: string[] = [];
    let studentsMoved = 0;
    let failedClassCreates = 0;
    for (const [i, snap] of snaps.entries()) {
      const plan = plans[i];
      const data = snap.data()!;
      const studentIds: string[] = Array.isArray(data.studentIds) ? data.studentIds : [];

      if (plan.action === "promote") {
        const newRef = db.collection("classes").doc(`${snap.id}_${toYear}`);
        writer.set(newRef, {
          name: plan.newName,
          classLevel: data.classLevel + 1,
          academicYear: toYear,
          studentIds,
          assignedTests: [],
          createdBy: uid,
          previousClassId: snap.id,
        }).catch((err: unknown) => {
          failedClassCreates++;
          console.error("promoteAcademicYear: class create failed", newRef.path, err);
        });
        for (const sid of studentIds) {
          update(writer, db.collection("users").doc(sid), { classId: newRef.id });
        }
        studentsMoved += studentIds.length;
      } else if (plan.action === "graduate") {
        for (const sid of studentIds) {
          update(writer, db.collection("users").doc(sid), {
            classId: "",
            graduated: true,
            graduationYear: toYear,
          });
        }
        graduateIds.push(...studentIds);
      } else {
        for (const sid of studentIds) {
          update(writer, db.collection("users").doc(sid), { classId: "" });
        }
      }
    }
    await writer.flush();
    if (failedClassCreates > 0) {
      // Old classes stay active, so the admin can simply run the transition again
      await writer.close();
      throw new HttpsError("internal", "Жаңа сыныптарды жасау мүмкін болмады. Қайталап көріңіз");
    }

    // Phase 2: disable graduates' login (accounts and results stay)
    const auth = getAuth();
    let graduatesDisabled = 0;
    for (let i = 0; i < graduateIds.length; i += AUTH_CONCURRENCY) {
      const chunk = graduateIds.slice(i, i + AUTH_CONCURRENCY);
      const settled = await Promise.allSettled(chunk.map((sid) => auth.updateUser(sid, { disabled: true })));
      graduatesDisabled += settled.filter((s) => s.status === "fulfilled").length;
    }

    // Phase 3: archive old classes last — an interrupted run leaves them active for a retry
    for (const snap of snaps) {
      update(writer, snap.ref, { archived: true, academicYear: fromYear });
    }
    await writer.close();

    const count = (a: ClassAction) => plans.filter((p) => p.action === a).length;
    return {
      promoted: count("promote"),
      graduated: count("graduate"),
      archived: count("archive"),
      studentsMoved,
      graduates: graduateIds.length,
      graduatesDisabled,
      failedWrites,
    };
  }
);
