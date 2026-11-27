import fs from "node:fs";
import path from "node:path";
import { loadConfig } from "./config.js";
import { normalizeUrl, stamp } from "./hash.js";
import { ResultStore } from "./store.js";

const number = value => typeof value === "number" && Number.isFinite(value) ? value : null;
const score = value => number(value) === null ? null : Math.round(value * 100);

/** Preserve the metrics v1 actually collected; newer audits remain unknown. */
export function convertLegacy(record, { timestamp, site, source } = {}) {
	const url = normalizeUrl(record.requestedUrl || record.url || "");
	if (!/^https?:\/\//.test(url)) throw new Error(`Missing measurement URL: ${source}`);
	const measuredAt = number(record.timestamp) ?? timestamp;
	if (!Number.isFinite(measuredAt)) throw new Error(`Missing measurement timestamp: ${source}`);
	const weight = record.weight || {};
	const byType = {};
	for (const type of ["document", "stylesheet", "script", "image", "font"]) {
		byType[type] = { bytes: number(weight[type]), requests: number(weight[`${type}Count`]) };
	}
	const categories = record.lighthouse || {};
	const requests = weight.summary?.match(/^(\d+) request/);
	const error = record.error ? String(record.error) : null;
	if (!error && Object.keys(categories).length === 0) throw new Error(`Missing Lighthouse scores: ${source}`);
	return {
		url,
		name: site?.name || new URL(url).hostname,
		group: site?.group || null,
		groupName: site?.groupName || null,
		timestamp: measuredAt,
		date: new Date(measuredAt).toISOString(),
		formFactor: categories.type || "mobile",
		requestedRuns: number(record.run?.total),
		completedRuns: error ? 0 : number(record.run?.total),
		durationMs: null,
		error,
		lab: error ? null : {
			requestedUrl: record.requestedUrl || record.url,
			finalUrl: record.url,
			// Old results do not establish redirect status or permanence.
			redirect: null,
			scores: {
				performance: score(categories.performance), accessibility: score(categories.accessibility),
				"best-practices": score(categories.bestPractices), seo: score(categories.seo),
			},
			timings: {
				fcp: number(record.firstContentfulPaint), lcp: number(record.largestContentfulPaint),
				si: number(record.speedIndex), tbt: number(record.totalBlockingTime),
				tti: number(record.timeToInteractive), cls: number(record.cumulativeLayoutShift),
				ttfb: number(record.timeToFirstByte), maxPotentialFid: number(record.maxPotentialFirstInputDelay),
			},
			weight: { total: number(weight.total), requests: requests ? Number(requests[1]) : null, byType },
			thirdParty: { bytes: number(weight.thirdParty), count: null, mainThreadMs: null, top: [] },
			mainThread: null, dom: null, waste: null, accessibility: null,
			bestPractices: null, seo: null, hygiene: null, lcpBreakdown: null,
			environment: { lighthouseVersion: categories.version || null, benchmarkIndex: null },
		},
		field: null,
		axe: record.axe || null,
		migratedFrom: { format: "speedlify1", file: source },
	};
}

function* measurements(directory) {
	if (!fs.existsSync(directory)) return;
	for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
		const file = path.join(directory, entry.name);
		if (entry.isDirectory()) yield* measurements(file);
		else if (/^date-\d+\.json$/.test(entry.name)) yield file;
	}
}

/** Rerunnable import of local data or the restored v1 Netlify cache. */
export async function migrateLegacy({ source = "_data/results", destination = "results", configFile = "config/sites.js" } = {}) {
	if (!fs.existsSync(source)) return { imported: 0, skipped: 0 };
	const config = await loadConfig(configFile);
	const sites = new Map(config.sites.map(site => [site.url, site]));
	const store = new ResultStore(destination);
	const summary = { imported: 0, skipped: 0 };
	for (const file of measurements(source)) {
		const old = JSON.parse(fs.readFileSync(file, "utf8"));
		const url = normalizeUrl(old.requestedUrl || old.url);
		const record = convertLegacy(old, {
			timestamp: Number(path.basename(file).match(/^date-(\d+)/)[1]),
			site: sites.get(url), source: path.relative(source, file).split(path.sep).join("/"),
		});
		const target = path.join(store.dirFor(url), `${stamp(new Date(record.timestamp))}.json`);
		if (fs.existsSync(target)) {
			const existing = JSON.parse(fs.readFileSync(target, "utf8"));
			// Category names and membership may change after the first import.
			const measurement = ({ name, group, groupName, migratedFrom, ...data }) => data;
			if (existing.migratedFrom && JSON.stringify(measurement(existing)) !== JSON.stringify(measurement(record))) {
				throw new Error(`Conflicting legacy measurements for ${url} at ${record.date}; originals were retained`);
			}
			summary.skipped++;
		} else {
			store.write(record);
			summary.imported++;
		}
		// V1 keyed its API by the final URL after redirects, not just the config URL.
		const apiFile = path.join(store.dirFor(url), "legacy-api.json");
		const previous = fs.existsSync(apiFile) ? JSON.parse(fs.readFileSync(apiFile, "utf8")).urls : [];
		const urls = [...new Set([...previous, old.requestedUrl, old.url].filter(value => typeof value === "string" && /^https?:\/\//.test(value)))].sort();
		if (JSON.stringify(previous) !== JSON.stringify(urls)) {
			fs.writeFileSync(apiFile, JSON.stringify({ urls }, null, 2) + "\n");
		}
	}
	return summary;
}
