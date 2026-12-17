import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { COLORS, checksBadge, computeBadge, diffIncidents, incidentsBadge, type Summary } from "../src/lib/status.ts";
import type { Check, Incident } from "../src/lib/types.ts";

function incident(uid: string, acknowledged = false): Incident {
  return {
    uid,
    kind: "check",
    state: "active",
    startedAt: "2026-12-17T10:00:00Z",
    acknowledgedAt: acknowledged ? "2026-12-17T10:05:00Z" : null,
  };
}

function check(uid: string, status: string, enabled = true): Check {
  return {
    uid,
    name: uid,
    slug: uid,
    type: "http",
    enabled,
    period: "00:01:00",
    status,
    createdAt: "2026-12-01T00:00:00Z",
  };
}

function summary(incidents: Incident[], checks: Check[] = []): Summary {
  const failing = checks.filter((c) => c.enabled && ["down", "degraded", "warning"].includes(c.status));
  return {
    fetchedAt: 0,
    organization: "acme",
    dashboardUrl: "https://solidping.io/d/orgs/acme",
    incidents,
    checks,
    failing,
    total: checks.filter((c) => c.enabled).length,
  };
}

describe("incidentsBadge", () => {
  it("is green without incident", () => {
    const badge = incidentsBadge(summary([]));
    assert.equal(badge.level, "ok");
    assert.equal(badge.color, COLORS.ok);
    assert.equal(badge.text, "✓");
  });

  it("is red with the count when one incident is not acknowledged", () => {
    const badge = incidentsBadge(summary([incident("a", true), incident("b")]));
    assert.equal(badge.level, "critical");
    assert.equal(badge.text, "2");
    assert.equal(badge.summary, "2 open incidents, 1 not acknowledged");
  });

  it("is orange when every incident is acknowledged", () => {
    const badge = incidentsBadge(summary([incident("a", true)]));
    assert.equal(badge.level, "warning");
    assert.equal(badge.summary, "1 open incident, all acknowledged");
  });

  it("caps the badge text", () => {
    const many = Array.from({ length: 120 }, (_, i) => incident(String(i)));
    assert.equal(incidentsBadge(summary(many)).text, "99+");
  });
});

describe("checksBadge", () => {
  it("is green when all checks are up", () => {
    const badge = checksBadge(summary([], [check("a", "up"), check("b", "down", false)]));
    assert.equal(badge.level, "ok");
    assert.equal(badge.summary, "All 1 checks are up");
  });

  it("is orange with the number of failing checks without incident", () => {
    const badge = checksBadge(summary([], [check("a", "down"), check("b", "warning"), check("c", "up")]));
    assert.equal(badge.level, "warning");
    assert.equal(badge.text, "2");
  });

  it("is red when an incident is open", () => {
    const badge = checksBadge(summary([incident("x")], [check("a", "down")]));
    assert.equal(badge.level, "critical");
    assert.equal(badge.text, "1");
    assert.equal(badge.summary, "1 failing check, 1 open incident");
  });
});

describe("computeBadge", () => {
  it("never reads as green without data", () => {
    assert.equal(computeBadge("incidents", undefined).level, "unknown");
  });

  it("shows the error", () => {
    const badge = computeBadge("checks", summary([]), "Invalid or expired API token");
    assert.equal(badge.level, "unknown");
    assert.equal(badge.text, "!");
    assert.equal(badge.title, "SolidPing: Invalid or expired API token");
  });
});

describe("diffIncidents", () => {
  it("reports nothing on the first fetch", () => {
    assert.deepEqual(diffIncidents(undefined, [incident("a")]), []);
  });

  it("reports opened and resolved incidents", () => {
    const changes = diffIncidents([incident("a"), incident("b")], [incident("b"), incident("c")]);
    assert.deepEqual(
      changes.map((c) => `${c.kind}:${c.incident.uid}`),
      ["opened:c", "resolved:a"],
    );
  });

  it("ignores an acknowledgement", () => {
    assert.deepEqual(diffIncidents([incident("a")], [incident("a", true)]), []);
  });
});
