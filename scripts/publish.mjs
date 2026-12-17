// Uploads a zip to the Chrome Web Store and submits it for review (Chrome Web Store API v2).
//
//   node scripts/publish.mjs solidping-chrome-<version>.zip
//
// Environment:
//   CWS_SERVICE_ACCOUNT_JSON  JSON key of the service account added in the Developer Dashboard (Account)
//   CWS_PUBLISHER_ID          Developer Dashboard, Publisher > Settings
//   CWS_EXTENSION_ID          the 32-letter item id
//
// The API cannot create an item: the first version is uploaded by hand in the Developer Dashboard.

import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";

const API = "https://chromewebstore.googleapis.com";
const SCOPE = "https://www.googleapis.com/auth/chromewebstore";

const zip = process.argv[2];
const { CWS_SERVICE_ACCOUNT_JSON, CWS_PUBLISHER_ID, CWS_EXTENSION_ID } = process.env;
if (!zip || !CWS_SERVICE_ACCOUNT_JSON || !CWS_PUBLISHER_ID || !CWS_EXTENSION_ID) {
  console.error(
    "usage: node scripts/publish.mjs <zip>, with CWS_SERVICE_ACCOUNT_JSON, CWS_PUBLISHER_ID and CWS_EXTENSION_ID set",
  );
  process.exit(1);
}
const item = `publishers/${CWS_PUBLISHER_ID}/items/${CWS_EXTENSION_ID}`;

async function accessToken() {
  const key = JSON.parse(CWS_SERVICE_ACCOUNT_JSON);
  const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: key.client_email,
    scope: SCOPE,
    aud: key.token_uri,
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(key.private_key, "base64url");
  const res = await fetch(key.token_uri, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`token: ${res.status} ${JSON.stringify(body)}`);
  return body.access_token;
}

async function call(token, method, url, body) {
  const res = await fetch(url, { method, headers: { Authorization: `Bearer ${token}` }, body });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${url}: ${res.status} ${JSON.stringify(json)}`);
  return json;
}

const token = await accessToken();

let upload = await call(token, "POST", `${API}/upload/v2/${item}:upload`, readFileSync(zip));
for (let i = 0; upload.uploadState === "IN_PROGRESS" && i < 30; i++) {
  await new Promise((r) => setTimeout(r, 5000));
  const status = await call(token, "GET", `${API}/v2/${item}:fetchStatus`);
  upload = { ...upload, uploadState: status.lastAsyncUploadState };
}
if (upload.uploadState !== "SUCCEEDED") throw new Error(`upload: ${JSON.stringify(upload)}`);
console.log(`uploaded ${zip} (version ${upload.crxVersion ?? "?"})`);

const published = await call(token, "POST", `${API}/v2/${item}:publish`);
console.log(`submitted for review: ${JSON.stringify(published)}`);
