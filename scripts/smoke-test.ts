// Exercises every API call of the extension against a real SolidPing server.
//
//   SOLIDPING_URL=http://localhost:4000 SOLIDPING_TOKEN=pat_... npm run test:api
//
// Read-only by default. SOLIDPING_WRITE=1 also acknowledges, then resolves, the
// newest active incident: use it against a test server only.

import { SolidPingClient } from "../src/lib/client.ts";
import { isFailing, searchChecks } from "../src/lib/format.ts";
import { checksBadge, incidentsBadge, type Summary } from "../src/lib/status.ts";

const token = process.env.SOLIDPING_TOKEN;
if (!token) throw new Error("SOLIDPING_TOKEN is required");
const client = new SolidPingClient({
  serverUrl: process.env.SOLIDPING_URL ?? "https://solidping.io",
  token,
  organization: process.env.SOLIDPING_ORG,
});

const me = await client.me();
const organization = await client.organization();
const dashboardUrl = await client.dashboardUrl();
console.log(`me: ${me.user.email}, organization: ${organization}, dashboard: ${dashboardUrl}`);

const [incidents, checks] = await Promise.all([client.listIncidents("active"), client.listChecks()]);
const summary: Summary = {
  fetchedAt: Date.now(),
  organization,
  dashboardUrl,
  incidents,
  checks,
  failing: checks.filter(isFailing),
  total: checks.filter((c) => c.enabled).length,
};
console.log(`checks: ${checks.length} (${summary.failing.length} failing), active incidents: ${incidents.length}`);
console.log(`incidents badge: ${JSON.stringify(incidentsBadge(summary))}`);
console.log(`checks badge: ${JSON.stringify(checksBadge(summary))}`);
const first = checks[0];
if (first) {
  const word = first.name.split(/\s+/)[0];
  console.log(`search "${word}": ${searchChecks(checks, word).length} match(es)`);
}

if (process.env.SOLIDPING_WRITE === "1" && incidents[0]) {
  const target = incidents[0];
  const acked = await client.acknowledgeIncident(target.uid);
  if (!acked.acknowledgedAt) throw new Error("acknowledge did not set acknowledgedAt");
  console.log(`acknowledged ${target.uid}`);
  const resolved = await client.resolveIncident(target.uid);
  console.log(`resolved ${target.uid}: state ${resolved.state}`);
}
console.log("OK");
