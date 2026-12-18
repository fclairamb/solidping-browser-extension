// Uploads a zip to the Chrome Web Store (API v2) and submits it for review.
//
//   SA_JSON="$(cat key.json)" PUBLISHER_ID=... EXTENSION_ID=... node scripts/publish-cws.mjs solidping-chrome-0.2.0.zip
//
// SA_JSON is the JSON key of the service account linked to the publisher. The script signs a JWT
// with it and trades it for an OAuth access token with the chromewebstore scope, so the account
// needs no IAM role (google-github-actions/auth with token_format asks the IAM Credentials API,
// which needs the account to hold Token Creator on itself). TOKEN, when set, is used as is.

import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";

const { SA_JSON, PUBLISHER_ID, EXTENSION_ID } = process.env;
const file = process.argv[2];
if ((!process.env.TOKEN && !SA_JSON) || !PUBLISHER_ID || !EXTENSION_ID || !file) {
  console.error(
    "usage: SA_JSON=... (or TOKEN=...) PUBLISHER_ID=... EXTENSION_ID=... node scripts/publish-cws.mjs <zip>",
  );
  process.exit(2);
}

const b64url = (data) => Buffer.from(data).toString("base64url");

/** Trades a service account key for an access token (OAuth 2.0 JWT bearer grant). */
async function accessToken(key) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: key.client_email,
      scope: "https://www.googleapis.com/auth/chromewebstore",
      aud: key.token_uri ?? "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const signature = createSign("RSA-SHA256").update(`${header}.${claims}`).sign(key.private_key, "base64url");
  const response = await fetch(key.token_uri ?? "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${signature}`,
    }),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`token exchange: HTTP ${response.status}\n${text}`);
  return JSON.parse(text).access_token;
}

const TOKEN = process.env.TOKEN || (await accessToken(JSON.parse(SA_JSON)));

const item = `publishers/${PUBLISHER_ID}/items/${EXTENSION_ID}`;
const api = "https://chromewebstore.googleapis.com";
const headers = { Authorization: `Bearer ${TOKEN}` };

async function call(method, url, body) {
  const response = await fetch(url, { method, headers, body });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${url}: HTTP ${response.status}\n${text}`);
  return text ? JSON.parse(text) : {};
}

const upload = await call("POST", `${api}/upload/v2/${item}:upload`, readFileSync(file));
console.log("upload:", JSON.stringify(upload));

// Large uploads are processed asynchronously: wait until the package is accepted.
let state = upload.uploadState;
for (let i = 0; state === "IN_PROGRESS"; i++) {
  if (i >= 30) throw new Error("upload still in progress after 5 minutes");
  await new Promise((resolve) => setTimeout(resolve, 10_000));
  const status = await call("GET", `${api}/v2/${item}:fetchStatus`);
  state = status.lastAsyncUploadState ?? status.uploadState;
  console.log("status:", JSON.stringify(status));
}
if (state && state !== "SUCCEEDED") throw new Error(`upload state ${state}`);

const publish = await call("POST", `${api}/v2/${item}:publish`, JSON.stringify({}));
console.log("publish:", JSON.stringify(publish));
