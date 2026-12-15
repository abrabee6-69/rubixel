import { build } from "esbuild";

/**
 * Prepares the Freebuff Sites bundle:
 *  - runs the Vite build
 *  - copies dist into freebuff-sites-build/assets
 *  - bundles src/worker.ts (assets + API) into a Worker module
 *  - writes the deploy manifest
 *
 * Run: npm run sites:build
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, "freebuff-sites-build");

process.chdir(root);
console.log("Building the app...");
execFileSync("npm", ["run", "build"], { stdio: "inherit" });

console.log("Copying static files...");
rmSync(resolve(out, "assets"), { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(resolve(root, "dist"), resolve(out, "assets"), { recursive: true });

console.log("Bundling the Worker...");
await build({
  entryPoints: [resolve(root, "src/worker.ts")],
  outfile: resolve(out, "worker.js"),
  bundle: true,
  format: "esm",
  target: "es2022",
  platform: "neutral",
  legalComments: "none",
});

writeFileSync(
  resolve(out, "manifest.json"),
  `${JSON.stringify(
    {
      entrypoint: "worker.js",
      compatibilityDate: "2026-10-01",
      compatibilityFlags: [],
      modules: [{ name: "worker.js", type: "esm", path: "worker.js" }],
      assetsDirectory: "assets",
      spa: true,
    },
    null,
    2
  )}\n`
);
writeFileSync(resolve(out, ".freebuff-generated"), "Freebuff Sites build output\n");
writeFileSync(
  resolve(out, "build.log"),
  `Built ${new Date().toISOString()}\n`
);

console.log("Ready: freebuff-sites-build/");
