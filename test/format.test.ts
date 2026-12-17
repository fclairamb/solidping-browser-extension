import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { checkTarget, displayStatus, incidentTitle, isFailing, searchChecks, timeAgo } from "../src/lib/format.ts";
import type { Check } from "../src/lib/types.ts";

function check(name: string, status: string, config: Record<string, unknown> = {}, enabled = true): Check {
  return {
    uid: name,
    name,
    slug: name.toLowerCase().replace(/\s+/g, "-"),
    type: "http",
    enabled,
    period: "00:01:00",
    status,
    config,
    createdAt: "2026-12-01T00:00:00Z",
    labels: { env: "prod" },
  };
}

describe("format", () => {
  it("shows a disabled check as paused", () => {
    assert.equal(displayStatus(check("a", "down", {}, false)), "paused");
    assert.equal(isFailing(check("a", "down", {}, false)), false);
    assert.equal(isFailing(check("a", "degraded")), true);
  });

  it("finds the target", () => {
    assert.equal(checkTarget(check("a", "up", { url: "https://acme.com" })), "https://acme.com");
    assert.equal(checkTarget(check("a", "up", { host: "acme.com", port: 443 })), "acme.com:443");
  });

  it("titles an incident", () => {
    assert.equal(incidentTitle({ uid: "1", kind: "check", state: "active", startedAt: "", checkName: "API" }), "API");
    assert.equal(incidentTitle({ uid: "1", kind: "check", state: "active", startedAt: "", number: 7 }), "Incident #7");
  });

  it("formats relative times", () => {
    const now = Date.parse("2026-12-17T12:00:00Z");
    assert.equal(timeAgo("2026-12-17T11:59:30Z", now), "just now");
    assert.equal(timeAgo("2026-12-17T11:45:00Z", now), "15 min ago");
    assert.equal(timeAgo("2026-12-17T09:00:00Z", now), "3 h ago");
    assert.equal(timeAgo("2026-12-15T12:00:00Z", now), "2 d ago");
    assert.equal(timeAgo(undefined, now), "");
  });
});

describe("searchChecks", () => {
  const checks = [
    check("Website", "up", { url: "https://www.acme.com" }),
    check("API health", "down", { url: "https://api.acme.com/health" }),
    check("Billing API", "up", { url: "https://billing.acme.com" }),
  ];

  it("lists failing checks first, then by name", () => {
    assert.deepEqual(
      searchChecks(checks, "").map((c) => c.name),
      ["API health", "Billing API", "Website"],
    );
  });

  it("matches every word on name, target and labels", () => {
    assert.deepEqual(
      searchChecks(checks, "api billing").map((c) => c.name),
      ["Billing API"],
    );
    assert.deepEqual(
      searchChecks(checks, "www.acme").map((c) => c.name),
      ["Website"],
    );
    assert.equal(searchChecks(checks, "env:prod").length, 3);
    assert.equal(searchChecks(checks, "nothing").length, 0);
  });
});
