import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Fails the build when a page or an image is missing.
 * Run: npm run check:build
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");
const problems = [];

if (!existsSync(resolve(dist, "index.html"))) {
  problems.push("dist/index.html is missing");
}

const data = readFileSync(resolve(root, "src/data.ts"), "utf8");
const images = [...data.matchAll(/image:\s*"([^"]+)"/g)].map((match) => match[1]);
for (const image of images) {
  if (!existsSync(resolve(dist, image))) problems.push(`image not in dist: ${image}`);
}

const html = existsSync(resolve(dist, "index.html")) ? readFileSync(resolve(dist, "index.html"), "utf8") : "";
for (const match of html.matchAll(/(?:src|href)="([^"]*\/assets\/[^"]+)"/g)) {
  // The base prefix (/ or /rubixel/) is not part of the folder on disk.
  const file = `assets/${match[1].split("/assets/")[1]}`;
  if (!existsSync(resolve(dist, file))) problems.push(`asset not in dist: ${match[1]}`);
}

if (!/Rubixel/.test(html)) problems.push("index.html has no title");

// The legal pages are real files, so they open from a pasted link.
for (const page of ["privacy", "terms", "seller-rules"]) {
  const file = resolve(dist, page, "index.html");
  if (!existsSync(file)) problems.push(`legal page not in dist: ${page}/index.html`);
  else if (!/Rubixel/.test(readFileSync(file, "utf8"))) problems.push(`legal page has no title: ${page}`);
}
if (!existsSync(resolve(dist, "legal.css"))) problems.push("legal.css is missing");

if (problems.length > 0) {
  console.error("Build check failed:");
  for (const problem of problems) console.error(`- ${problem}`);
  process.exit(1);
}

console.log(`Build check passed: ${images.length} images, assets and index.html are in place.`);
