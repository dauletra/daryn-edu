/**
 * Cloud Functions entrypoint.
 *
 * Each function is defined in its own file; this index only re-exports them
 * so Firebase can discover them at deploy time. Splitting keeps cold-start
 * bundle small per function (e.g. submitTest doesn't load the AI prompt).
 */

// Must stay the first import: sets maxInstances before the functions are defined
import "./globalOptions";

export { generateQuestions } from "./ai/generateQuestions";
export { generateReport } from "./ai/generateReport";
export { generateCompareReport } from "./ai/generateCompareReport";
export { getAiSettings, saveAiSettings, getAiLimits, saveAiLimits } from "./ai/aiSettings";
export { startTest } from "./tests/startTest";
export { submitTest } from "./tests/submitTest";
export { logTestEvent } from "./tests/logTestEvent";
export { copyTests } from "./tests/copyTests";
export { amendQuestion } from "./tests/amendQuestion";
export { migrateResultsData } from "./maintenance/migrateResultsData";
export { cleanupOldResults } from "./maintenance/cleanupOldResults";
export { finalizeAbandoned } from "./maintenance/finalizeAbandoned";
export { getOpenTest } from "./tests/openTest";
export { getMyResults } from "./tests/myResults";
export { createStudents, createModerator, resetStudentPassword, deleteStudents } from "./users/accounts";
export { onUserDeleted } from "./auth/onUserDeleted";
export { promoteAcademicYear } from "./classes/promoteAcademicYear";
