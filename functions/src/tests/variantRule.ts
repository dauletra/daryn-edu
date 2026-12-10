/**
 * Variants: tests of one bank with the same subject and class level. A student takes one
 * of them per quarter. If the class is moved to another variant after the student took the
 * first, the new one must not open a second attempt.
 */
export interface VariantKey {
  id: string;
  testBankId: string;
  subjectId: string;
  classLevel: number;
}

export interface AttemptLike {
  testId: string;
  subjectId?: string;
  classLevel?: number;
  status?: string;
}

/** The student's attempt at another variant of the test, finished ones first; null if none. */
export function pickOtherVariantAttempt<T extends AttemptLike>(attempts: T[], test: VariantKey): T | null {
  const others = attempts.filter(
    (a) => a.testId !== test.id && a.subjectId === test.subjectId && a.classLevel === test.classLevel
  );
  return others.find((a) => a.status === "completed") ?? others[0] ?? null;
}
