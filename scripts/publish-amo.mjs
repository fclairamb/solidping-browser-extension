// Uploads the Firefox zip to addons.mozilla.org (API v5), as a listed version, with its source.
//
//   AMO_JWT_ISSUER=user:... AMO_JWT_SECRET=... node scripts/publish-amo.mjs solidping-firefox-0.4.0.zip source.zip
//
// The first run creates the add-on (its name and description come from the manifest; the
// categories, summary and license below); later runs add a version. Mozilla reviews each version
// before it is public. The source archive is required because the code is bundled by esbuild.
//
// Credentials: https://addons.mozilla.org/developers/addon/api/key/ (JWT issuer and secret).

import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename } from "node:path";

const API = "https://addons.mozilla.org/api/v5";
const GUID = "browser-extension@solidping.io";
const LISTING = {
  categories: { firefox: ["alerts-updates", "web-development"] },
  summary: {
    "en-US":
      "Your SolidPing uptime at a glance: incident badge, check search and notifications, for solidping.io or your own server.",
  },
};
const LICENSE = "MIT";

const { AMO_JWT_ISSUER, AMO_JWT_SECRET } = process.env;
const [file, source] = process.argv.slice(2);
if (!AMO_JWT_ISSUER || !AMO_JWT_SECRET || !file || !source) {
  console.error("usage: AMO_JWT_ISSUER=... AMO_JWT_SECRET=... node scripts/publish-amo.mjs <zip> <source zip>");
  process.exit(2);
}

/** A fresh JWT per request: HS256, at most five minutes long (AMO's limit). */
function authorization() {
  const b64url = (data) => Buffer.from(data).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({ iss: AMO_JWT_ISSUER, jti: randomUUID(), iat: now, exp: now + 240 }));
  const signature = createHmac("sha256", AMO_JWT_SECRET).update(`${header}.${claims}`).digest("base64url");
  return `JWT ${header}.${claims}.${signature}`;
}

async function call(method, path, body) {
  const headers = { Authorization: authorization() };
  if (body !== undefined && !(body instanceof FormData)) headers["Content-Type"] = "application/json";
  const response = await fetch(`${API}${path}`, {
    method,
    headers,
    body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: response.status, data };
}

function fail(step, { status, data }) {
  console.error(`${step}: HTTP ${status}`);
  console.error(typeof data === "string" ? data : JSON.stringify(data, null, 2));
  process.exit(1);
}

const fileForm = (field, path) => {
  const form = new FormData();
  form.append(field, new Blob([readFileSync(path)]), basename(path));
  return form;
};

// 1. Upload, then wait for Mozilla's validation (usually under a minute).
const uploadForm = fileForm("upload", file);
uploadForm.append("channel", "listed");
const upload = await call("POST", "/addons/upload/", uploadForm);
if (upload.status !== 201 && upload.status !== 202) fail("upload", upload);
const uuid = upload.data.uuid;
let detail = upload;
for (let i = 0; i < 60 && !detail.data.processed; i++) {
  await new Promise((resolve) => setTimeout(resolve, 5000));
  detail = await call("GET", `/addons/upload/${uuid}/`);
  if (detail.status !== 200) fail("upload status", detail);
}
if (!detail.data.processed) fail("upload not processed after 5 minutes", detail);
if (!detail.data.valid) {
  for (const message of detail.data.validation?.messages ?? []) {
    if (message.type === "error") console.error(`::error::${message.message} (${message.file ?? "manifest"})`);
  }
  fail("upload is not valid", { status: detail.status, data: detail.data.validation?.summary });
}
console.log(`upload ${uuid}: valid, version ${detail.data.version}`);

// 2. A new add-on the first time, a new version afterwards.
const existing = await call("GET", `/addons/addon/${encodeURIComponent(GUID)}/`);
if (existing.status === 404) {
  const created = await call("POST", "/addons/addon/", { ...LISTING, version: { upload: uuid, license: LICENSE } });
  if (created.status !== 201) fail("create add-on", created);
  console.log(`created add-on ${created.data.slug} (${GUID})`);
} else if (existing.status === 200) {
  const created = await call("POST", `/addons/addon/${encodeURIComponent(GUID)}/versions/`, { upload: uuid });
  if (created.status !== 201) fail("create version", created);
} else {
  fail("add-on lookup", existing);
}

// 3. Attach the source code to the version (addressed by its version number).
const sourced = await call(
  "PATCH",
  `/addons/addon/${encodeURIComponent(GUID)}/versions/${detail.data.version}/`,
  fileForm("source", source),
);
if (sourced.status !== 200) fail("attach source", sourced);
console.log(`version ${detail.data.version} submitted for review, with its source`);
