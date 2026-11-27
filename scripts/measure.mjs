import "../lib/env.js";
import puppeteer from "puppeteer";

// chrome-launcher respects CHROME_PATH. Netlify does not ship Chrome itself.
process.env.CHROME_PATH ||= await puppeteer.executablePath();
process.argv.splice(2, 0, "measure");
await import("../bin/speedlify.js");
