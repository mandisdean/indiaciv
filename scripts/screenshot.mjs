// Headless screenshots of the local server + console-error check. Usage: node scripts/screenshot.mjs [baseUrl]
// Needs Playwright (npm i -D playwright) and a Chrome/Chromium; set CHROME=/path/to/chrome to use a system browser.
import { chromium } from "playwright";
const base = process.argv[2] || "http://localhost:8000/";
const shots = [
  { file: "docs/screenshot.png", hash: "", w: 1400, h: 900 },
  { file: "docs/og-image.png", hash: "", w: 1200, h: 630 },
  { file: "docs/screenshot-income.png", hash: "#lens=pc_nsdp", w: 1400, h: 900 },
  { file: "docs/screenshot-mumbai.png", hash: "#city=mumbai", w: 1400, h: 900, zoom: true },
];
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox"] });
const errors = [];
for (const s of shots) {
  const page = await browser.newPage({ viewport: { width: s.w, height: s.h } });
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${s.file}: ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`${s.file}: ${e.message}`));
  page.on("requestfailed", (r) => errors.push(`${s.file}: failed ${r.url()}`));
  await page.goto(base + s.hash, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !document.getElementById("loading"));
  if (s.zoom) await page.evaluate(() => window.indiaciv.selectCity("mumbai", true));
  await page.waitForTimeout(900);
  await page.screenshot({ path: s.file });
  console.log("saved", s.file);
  await page.close();
}
await browser.close();
if (errors.length) { console.error("CONSOLE ERRORS:\n" + errors.join("\n")); process.exit(1); }
console.log("no console errors");
