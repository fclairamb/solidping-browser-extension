// Archives the source of HEAD for addons.mozilla.org, which asks for it because the code is
// bundled: solidping-browser-extension-<version>-source.zip. Rebuild with `npm ci && npm run zip`.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const archive = `solidping-browser-extension-${version}-source.zip`;
execFileSync("git", ["archive", "--format=zip", `--output=${archive}`, "HEAD"]);
console.log(archive);
