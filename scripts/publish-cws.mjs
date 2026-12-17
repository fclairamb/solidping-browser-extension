// Uploads a zip to the Chrome Web Store (API v2) and submits it for review.
//
//   TOKEN=... PUBLISHER_ID=... EXTENSION_ID=... node scripts/publish-cws.mjs solidping-chrome-0.2.0.zip
//
// TOKEN is an OAuth access token with the https://www.googleapis.com/auth/chromewebstore scope
// (the release workflow mints it from the service account linked to the publisher).

import { readFileSync } from "node:fs";

const { TOKEN, PUBLISHER_ID, EXTENSION_ID } = process.env;
const file = process.argv[2];
if (!TOKEN || !PUBLISHER_ID || !EXTENSION_ID || !file) {
  console.error("usage: TOKEN=... PUBLISHER_ID=... EXTENSION_ID=... node scripts/publish-cws.mjs <zip>");
  process.exit(2);
}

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
