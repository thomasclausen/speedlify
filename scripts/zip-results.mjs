import "../lib/env.js";
import zip from "cross-zip";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const input = path.resolve(process.env.SPEEDLIFY_RESULTS_DIR || "results");
const output = path.resolve("_site/results.zip");
await fs.mkdir(input, { recursive: true });
await fs.mkdir(path.dirname(output), { recursive: true });
await promisify(zip.zip)(input, output);
