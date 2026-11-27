import "../lib/env.js";
import { fileURLToPath } from "node:url";
import { runNode } from "../lib/build-process.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const npmCli = process.env.npm_execpath;

const run = (args, options) => runNode(args, { cwd: root, ...options });

await run(["scripts/migrate-legacy.mjs"]);
if (process.env.CONTEXT === "production" && process.env.SPEEDLIFY_SKIP_MEASURE !== "1") {
	const minutes = Number(process.env.SPEEDLIFY_MEASURE_MINUTES || 8);
	const limit = Number(process.env.SPEEDLIFY_MEASURE_LIMIT || 5);
	if (!(minutes > 0 && minutes <= 10) || !Number.isInteger(limit) || limit < 1) {
		throw new Error("SPEEDLIFY_MEASURE_MINUTES must be > 0 and <= 10; SPEEDLIFY_MEASURE_LIMIT must be a positive integer");
	}
	await run(["scripts/measure.mjs", `--limit=${limit}`], { timeoutMs: minutes * 60_000 });
} else {
	console.log("Skipping measurements for a local/preview build or SPEEDLIFY_SKIP_MEASURE=1.");
}

if (!npmCli) throw new Error("Run this build with npm run build-production");
await run([npmCli, "run", "build"]);
await run(["scripts/zip-results.mjs"]);
