import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { normalizeUrl, SolidPingClient, type SolidPingError } from "../src/lib/client.ts";
import { originPattern, withDefaults } from "../src/lib/settings.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function fakeFetch(routes: Record<string, { status?: number; body: unknown }>, calls: string[] = []) {
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(`${init?.method ?? "GET"} ${url}`);
    assert.equal((init?.headers as Record<string, string> | undefined)?.Authorization, "Bearer pat_test");
    const path = new URL(url).pathname;
    const route = routes[path];
    if (!route) return new Response(JSON.stringify({ title: "Not found" }), { status: 404 });
    return new Response(JSON.stringify(route.body), { status: route.status ?? 200 });
  }) as typeof fetch;
}

describe("SolidPingClient", () => {
  it("finds the organization from the token and builds dashboard links", async () => {
    const calls: string[] = [];
    fakeFetch(
      {
        "/api/v1/auth/me": {
          body: { user: { uid: "u", email: "alice@acme.com" }, organization: { slug: "acme", name: "Acme" } },
        },
        "/api/v1/orgs/acme/incidents": { body: { data: [{ uid: "i1" }] } },
      },
      calls,
    );
    const client = new SolidPingClient({ serverUrl: "status.acme.com/", token: " pat_test " });
    assert.equal(client.baseUrl, "https://status.acme.com");
    assert.equal(await client.dashboardUrl(), "https://status.acme.com/d/orgs/acme");
    const incidents = await client.listIncidents();
    assert.equal(incidents.length, 1);
    assert.equal(calls.filter((c) => c.endsWith("/auth/me")).length, 1, "organization is cached");
    assert.match(calls.at(-1) ?? "", /state=active/);
  });

  it("follows the check pagination", async () => {
    let page = 0;
    globalThis.fetch = (async (input: string | URL) => {
      const url = new URL(String(input));
      page++;
      const cursor = url.searchParams.get("cursor");
      const body = cursor ? { data: [{ uid: "c2" }] } : { data: [{ uid: "c1" }], pagination: { cursor: "next" } };
      return new Response(JSON.stringify(body));
    }) as typeof fetch;
    const client = new SolidPingClient({ serverUrl: "https://solidping.io", token: "pat_test", organization: "acme" });
    const checks = await client.listChecks();
    assert.deepEqual(
      checks.map((c) => c.uid),
      ["c1", "c2"],
    );
    assert.equal(page, 2);
  });

  it("turns API errors into readable messages", async () => {
    fakeFetch({ "/api/v1/auth/me": { status: 401, body: { title: "Unauthorized", code: "UNAUTHORIZED" } } });
    const client = new SolidPingClient({ serverUrl: "https://solidping.io", token: "pat_test" });
    await assert.rejects(client.organization(), (error: SolidPingError) => {
      assert.equal(error.status, 401);
      assert.equal(error.message, "Invalid or expired API token");
      return true;
    });
  });
});

describe("settings", () => {
  it("normalizes stored values", () => {
    const settings = withDefaults({ serverUrl: "status.acme.com/", badgeMode: "nope" as never, refreshMinutes: 3 });
    assert.equal(settings.serverUrl, "https://status.acme.com");
    assert.equal(settings.badgeMode, "incidents");
    assert.equal(settings.refreshMinutes, 1);
    assert.equal(settings.notifications, true);
  });

  it("builds the host permission pattern", () => {
    assert.equal(originPattern("http://localhost:4000/some/path"), "http://localhost:4000/*");
    assert.equal(normalizeUrl(""), "https://solidping.io");
  });
});
