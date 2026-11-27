import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { convertLegacy, migrateLegacy } from "../lib/migrate-legacy.js";
import { ResultStore } from "../lib/store.js";
import { buildReport } from "../lib/report.js";
import { loadConfig } from "../lib/config.js";
import { shortHash } from "../lib/hash.js";
import { runNode } from "../lib/build-process.js";
import { createRequire } from "node:module";

const temporary = [];
afterEach(() => {
	for (const dir of temporary.splice(0)) {
		const absolute = path.resolve(dir);
		assert.ok(absolute.startsWith(path.resolve(os.tmpdir()) + path.sep));
		fs.rmSync(absolute, { recursive: true, force: true });
	}
});

const legacy = (overrides = {}) => ({
	url: "https://thomasclausen.dk/det-er-mig/", requestedUrl: "https://thomasclausen.dk/det-er-mig/",
	timestamp: Date.UTC(2020, 5, 1),
	lighthouse: { version: "6.0.0", performance: 0.95, accessibility: 1, bestPractices: 0.9, seo: 0.88 },
	firstContentfulPaint: 1000, largestContentfulPaint: 1500, totalBlockingTime: 0,
	cumulativeLayoutShift: 0, speedIndex: 1200, timeToFirstByte: 90,
	weight: { summary: "4 requests • 2 KiB", total: 2048, document: 1024, script: 1024, scriptCount: 1 },
	axe: { passes: 12, violations: 0 }, run: { total: 3, number: 2 }, ...overrides,
});

function fixture() {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "speedlify-migration-"));
	temporary.push(dir);
	const source = path.join(dir, "legacy");
	fs.mkdirSync(path.join(source, "isolated", "oldhash"), { recursive: true });
	const file = path.join(source, "isolated", "oldhash", `date-${legacy().timestamp}.json`);
	fs.writeFileSync(file, JSON.stringify(legacy()));
	return { dir, file, source, destination: path.join(dir, "results") };
}

test("legacy conversion preserves measured zeroes, scales scores, and leaves unavailable audits unknown", () => {
	const result = convertLegacy(legacy(), { source: "oldhash/date-1.json" });
	assert.equal(result.lab.scores.performance, 95);
	assert.equal(result.lab.scores["best-practices"], 90);
	assert.equal(result.lab.timings.tbt, 0);
	assert.equal(result.lab.timings.cls, 0);
	assert.equal(result.lab.weight.requests, 4);
	assert.equal(result.lab.weight.byType.script.bytes, 1024);
	assert.equal(result.lab.dom, null);
	assert.equal(result.lab.waste, null);
	assert.equal(result.field, null);
	assert.equal(result.axe.violations, 0);
});

test("redirected legacy results keep the requested URL's history", () => {
	const result = convertLegacy(legacy({ url: "https://new.example/" }));
	assert.equal(result.url, "https://thomasclausen.dk/det-er-mig");
	assert.equal(result.lab.finalUrl, "https://new.example/");
	assert.equal(result.lab.redirect, null);
});

test("failed legacy results and filename timestamps remain representable", () => {
	const result = convertLegacy(legacy({ timestamp: undefined, lighthouse: undefined, error: "Timed out" }), { timestamp: 1000 });
	assert.equal(result.timestamp, 1000);
	assert.equal(result.error, "Timed out");
	assert.equal(result.lab, null);
	assert.equal(result.completedRuns, 0);
});

test("import is rerunnable, retains originals, rebuilds history, and keeps legacy API hashes", async () => {
	const f = fixture();
	const original = fs.readFileSync(f.file, "utf8");
	assert.deepEqual(await migrateLegacy(f), { imported: 1, skipped: 0 });
	assert.deepEqual(await migrateLegacy(f), { imported: 0, skipped: 1 });
	assert.equal(fs.readFileSync(f.file, "utf8"), original);
	const report = await buildReport({ resultsDir: f.destination, configFile: "config/sites.js" });
	const entry = report.entries.find(entry => entry.url === "https://thomasclausen.dk/det-er-mig");
	assert.equal(entry.latest.lab.scores.performance, 95);
	assert.equal(entry.history.length, 1);
	assert.ok(report.compatRoutes.some(route => route.hash === shortHash(legacy().requestedUrl)));
});

test("an existing native result is not overwritten by an import", async () => {
	const f = fixture();
	const store = new ResultStore(f.destination);
	const native = convertLegacy(legacy());
	delete native.migratedFrom;
	native.lab.scores.performance = 100;
	store.write(native);
	assert.deepEqual(await migrateLegacy(f), { imported: 0, skipped: 1 });
	assert.equal(store.latest(native.url).lab.scores.performance, 100);
});

test("legacy hashes for redirect destinations still resolve to the migrated measurement", async () => {
	const f = fixture();
	fs.writeFileSync(f.file, JSON.stringify(legacy({ url: "https://redirected.example/about/" })));
	await migrateLegacy(f);
	const report = await buildReport({ resultsDir: f.destination, configFile: "config/sites.js" });
	const route = report.compatRoutes.find(route => route.hash === shortHash("https://redirected.example/about/"));
	assert.ok(route);
	assert.equal(route.lighthouse.performance, .95);
	assert.deepEqual(await migrateLegacy(f), { imported: 0, skipped: 1 });
});

test("renaming a category does not break later imports from the old cache", async () => {
	const f = fixture();
	await migrateLegacy(f);
	const configFile = path.join(f.dir, "renamed.mjs");
	fs.writeFileSync(configFile, `export default { groups: { renamed: { name: "New category name", sites: [{ url: ${JSON.stringify(legacy().requestedUrl)} }] } } };`);
	assert.deepEqual(await migrateLegacy({ ...f, configFile }), { imported: 0, skipped: 1 });
});

test("an instance with no legacy cache can build normally", async () => {
	assert.deepEqual(await migrateLegacy({ source: path.join(os.tmpdir(), "speedlify-no-such-legacy-cache") }), { imported: 0, skipped: 0 });
});

test("all original categories and URLs retain their cadence and are enabled", async () => {
	const config = await loadConfig();
	assert.deepEqual(Object.keys(config.groups).sort(), ["gotcha-dynamicweb", "gotcha-umbraco", "side-projects", "thomasclausen"]);
	assert.equal(config.sites.length, 65);
	assert.ok(config.sites.every(site => site.freshnessHours === 23));
	const urls = JSON.parse(fs.readFileSync("config/legacy-api-urls.json")).urls;
	assert.equal(urls.length, 65);
});

test("the CommonJS Netlify plugin restores both history formats and saves v2 data", async () => {
	const plugin = createRequire(import.meta.url)("../plugins/keep-data-cache/index.js");
	const restored = [], saved = [];
	const utils = { cache: { restore: async file => restored.push(file), save: async file => saved.push(file) } };
	await plugin.onPreBuild({ utils });
	await plugin.onPostBuild({ utils });
	assert.deepEqual(restored, ["./results", "./logs", "./_data/results"]);
	assert.deepEqual(saved, restored);
});

test("build subprocess errors are reported", async () => {
	await assert.rejects(runNode(["-e", "process.exit(2)"]), /exited with code 2/);
});

test("a timed-out measurement process does not prevent publishing completed results", async () => {
	const result = await runNode(["-e", "setInterval(() => {}, 1000)"], { timeoutMs: 300 });
	assert.equal(result.timedOut, true);
});
