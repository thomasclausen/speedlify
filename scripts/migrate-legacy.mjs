import "../lib/env.js";
import { migrateLegacy } from "../lib/migrate-legacy.js";

const summary = await migrateLegacy({ destination: process.env.SPEEDLIFY_RESULTS_DIR || "results" });
console.log(`Legacy history: ${summary.imported} imported, ${summary.skipped} already present.`);
