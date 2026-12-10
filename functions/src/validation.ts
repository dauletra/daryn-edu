import { HttpsError, type CallableRequest } from "firebase-functions/v2/https";
import { db } from "./firebaseAdmin";

/**
 * Input checks shared by callable functions. request.data comes straight from the
 * client: it may be null, a string, or have fields of any type, so every field is
 * checked before use (a bad value must give invalid-argument, not internal).
 */

export type Role = "admin" | "moderator" | "student";

/** request.data as a plain object (null, arrays and primitives → {}). */
export function requestData(request: CallableRequest): Record<string, unknown> {
  const d: unknown = request.data;
  return d && typeof d === "object" && !Array.isArray(d) ? (d as Record<string, unknown>) : {};
}

export function requireAuth(request: CallableRequest): string {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Авторизация қажет");
  }
  return request.auth.uid;
}

/**
 * The caller's profile with one of the given roles. A blocked moderator
 * (disabled: true) is refused, same as in firestore.rules.
 */
export async function requireRole(
  request: CallableRequest,
  roles: Role[]
): Promise<{ uid: string; role: Role; profile: FirebaseFirestore.DocumentData }> {
  const uid = requireAuth(request);
  const profile = (await db.collection("users").doc(uid).get()).data();
  const role = profile?.role as Role | undefined;
  if (!profile || !role || !roles.includes(role) || (role === "moderator" && profile.disabled === true)) {
    throw new HttpsError("permission-denied", "Рұқсат жоқ");
  }
  return { uid, role, profile };
}

/** Firestore document id: non-empty, no slashes, bounded. */
const DOC_ID = /^[A-Za-z0-9_-]{1,128}$/;

export function docId(value: unknown, field: string): string {
  if (typeof value !== "string" || !DOC_ID.test(value)) {
    throw new HttpsError("invalid-argument", `${field}: қате мән`);
  }
  return value;
}

export function docIds(value: unknown, field: string, max: number): string[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > max) {
    throw new HttpsError("invalid-argument", `${field}: 1–${max} элемент болуы керек`);
  }
  return [...new Set(value.map((v) => docId(v, field)))];
}

export function str(
  value: unknown,
  field: string,
  opts: { min?: number; max: number; optional?: boolean }
): string {
  if (value === undefined && opts.optional) return "";
  if (typeof value !== "string") {
    throw new HttpsError("invalid-argument", `${field}: мәтін болуы керек`);
  }
  const s = value.trim();
  if (s.length < (opts.min ?? 1) || s.length > opts.max) {
    throw new HttpsError("invalid-argument", `${field}: ұзындығы ${opts.min ?? 1}–${opts.max} таңба`);
  }
  return s;
}

export function int(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new HttpsError("invalid-argument", `${field}: ${min}–${max} аралығындағы бүтін сан`);
  }
  return value;
}

export function bool(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}
