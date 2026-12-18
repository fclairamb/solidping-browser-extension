// Bundles the extension for one browser: Chrome into dist/, Firefox into dist-firefox/.
//
//   npm run build            dist/: load it unpacked in Chrome (chrome://extensions)
//   npm run build:firefox    dist-firefox/: load it in Firefox (about:debugging, This Firefox)
//   npm run zip              solidping-chrome-<version>.zip and solidping-firefox-<version>.zip
//
// The code is the same for both. static/manifest.json is the Chrome manifest, and
// static/manifest.firefox.json overlays it for Firefox: each of its top-level keys replaces the
// Chrome one, and a null value removes it.

import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const BROWSERS = {
  chrome: { outdir: "dist", target: "chrome120", overlay: null },
  firefox: { outdir: "dist-firefox", target: "firefox140", overlay: "static/manifest.firefox.json" },
};

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const zip = process.argv.includes("--zip");
const only = process.argv.find((arg) => arg.startsWith("--browser="))?.slice("--browser=".length);
const names = only ? [only] : zip ? Object.keys(BROWSERS) : ["chrome"];

for (const name of names) {
  const browser = BROWSERS[name];
  if (!browser) {
    console.error(`unknown browser ${name}: ${Object.keys(BROWSERS).join(", ")}`);
    process.exit(2);
  }
  const { outdir } = browser;
  rmSync(outdir, { recursive: true, force: true });
  mkdirSync(outdir, { recursive: true });

  await build({
    entryPoints: ["src/background.ts", "src/popup.ts", "src/options.ts"],
    outdir,
    bundle: true,
    format: "esm",
    target: browser.target,
    minify: false,
    sourcemap: false,
    legalComments: "none",
    logLevel: "warning",
  });

  cpSync("static", outdir, { recursive: true, filter: (src) => !/manifest\.\w+\.json$/.test(src) });
  const manifest = JSON.parse(readFileSync("static/manifest.json", "utf8"));
  if (browser.overlay) {
    for (const [key, value] of Object.entries(JSON.parse(readFileSync(browser.overlay, "utf8")))) {
      if (value === null) delete manifest[key];
      else manifest[key] = value;
    }
  }
  manifest.version = pkg.version;
  writeFileSync(`${outdir}/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);

  if (zip) {
    const archive = `solidping-${name}-${pkg.version}.zip`;
    rmSync(archive, { force: true });
    execFileSync("zip", ["-qr", `../${archive}`, "."], { cwd: outdir });
    console.log(archive);
  }
  console.log(`${outdir}/ (${name}, version ${pkg.version})`);
}
