// Bundles the extension into dist/ (and dist/solidping-chrome-<version>.zip with --zip).
//
//   npm run build   load dist/ as an unpacked extension
//   npm run zip     archive for the Chrome Web Store

import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist", { recursive: true });

await build({
  entryPoints: ["src/background.ts", "src/popup.ts", "src/options.ts"],
  outdir: "dist",
  bundle: true,
  format: "esm",
  target: "chrome120",
  minify: false,
  sourcemap: false,
  legalComments: "none",
  logLevel: "warning",
});

cpSync("static", "dist", { recursive: true });
const manifest = JSON.parse(readFileSync("static/manifest.json", "utf8"));
manifest.version = pkg.version;
writeFileSync("dist/manifest.json", `${JSON.stringify(manifest, null, 2)}\n`);

if (process.argv.includes("--zip")) {
  const zip = `solidping-chrome-${pkg.version}.zip`;
  execFileSync("zip", ["-qr", `../${zip}`, "."], { cwd: "dist" });
  console.log(zip);
}
console.log(`dist/ (version ${pkg.version})`);
