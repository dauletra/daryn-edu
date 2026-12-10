import { setGlobalOptions } from "firebase-functions/v2";

// Upper bound for every function (individual ones set lower): a buggy client
// loop or abuse can't scale instances — and the bill — without limit. 10
// instances × 80 concurrent requests is far above a school's exam peak.
// Imported first in index.ts: options are read when each function is defined.
setGlobalOptions({ maxInstances: 10 });
