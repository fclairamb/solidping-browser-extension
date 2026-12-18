import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type DeviceFlowError, onServer, pollDeviceToken, startDeviceFlow, waitForToken } from "../src/lib/device.ts";

type Answer = { status?: number; body: unknown };

function fetcher(answers: Answer[], calls: { url: string; body: unknown }[] = []): typeof fetch {
  return (async (input: string | URL, init?: RequestInit) => {
    calls.push({ url: String(input), body: JSON.parse(String(init?.body ?? "null")) });
    const answer = answers.shift();
    if (!answer) throw new Error("unexpected call");
    return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200 });
  }) as typeof fetch;
}

describe("device sign-in", () => {
  it("starts the flow and puts the approval page on the server the user typed", async () => {
    const calls: { url: string; body: unknown }[] = [];
    const auth = await startDeviceFlow(
      "ping.acme.com/",
      fetcher(
        [
          {
            body: {
              device_code: "dc",
              user_code: "ABCD-EFGH",
              verification_uri: "http://localhost:4000/d/device",
              verification_uri_complete: "http://localhost:4000/d/device?user_code=ABCD-EFGH",
              expires_in: 899,
              interval: 5,
            },
          },
        ],
        calls,
      ),
    );
    assert.equal(calls[0].url, "https://ping.acme.com/api/v1/auth/device");
    assert.deepEqual(calls[0].body, { clientName: "SolidPing for Chrome", clientId: "solidping-chrome" });
    assert.equal(auth.verificationUriComplete, "https://ping.acme.com/d/device?user_code=ABCD-EFGH");
    assert.equal(auth.userCode, "ABCD-EFGH");
    assert.equal(auth.interval, 5);
  });

  it("explains that an old server needs a token", async () => {
    await assert.rejects(
      startDeviceFlow("https://solidping.io", fetcher([{ status: 404, body: { title: "Not found" } }])),
      (error: DeviceFlowError) => error.code === "unsupported",
    );
  });

  it("maps the RFC 8628 answers", async () => {
    const answers: Answer[] = [
      { status: 400, body: { error: "authorization_pending" } },
      { status: 400, body: { error: "slow_down" } },
      { body: { access_token: "pat_x", token_type: "Bearer" } },
    ];
    const f = fetcher(answers);
    assert.deepEqual(await pollDeviceToken("https://solidping.io", "dc", f), { kind: "pending" });
    assert.deepEqual(await pollDeviceToken("https://solidping.io", "dc", f), { kind: "slow_down" });
    assert.deepEqual(await pollDeviceToken("https://solidping.io", "dc", f), { kind: "token", token: "pat_x" });
    await assert.rejects(
      pollDeviceToken("https://solidping.io", "dc", fetcher([{ status: 400, body: { error: "access_denied" } }])),
      (error: DeviceFlowError) => error.code === "access_denied",
    );
  });

  it("waits, slows down when asked, and returns the token", async () => {
    const waits: number[] = [];
    let clock = 0;
    const calls: { url: string; body: unknown }[] = [];
    const token = await waitForToken(
      "https://solidping.io",
      { deviceCode: "dc", userCode: "", verificationUri: "", verificationUriComplete: "", expiresIn: 900, interval: 5 },
      {
        fetcher: fetcher(
          [
            { status: 400, body: { error: "authorization_pending" } },
            { status: 400, body: { error: "slow_down" } },
            { body: { access_token: "pat_ok" } },
          ],
          calls,
        ),
        sleep: async (ms) => {
          waits.push(ms);
          clock += ms;
        },
        now: () => clock,
      },
    );
    assert.equal(token, "pat_ok");
    assert.deepEqual(waits, [5000, 5000, 10000]);
    assert.deepEqual(calls[0].body, {
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code: "dc",
      client_id: "solidping-chrome",
    });
  });

  it("gives up when the code expires", async () => {
    let clock = 0;
    await assert.rejects(
      waitForToken(
        "https://solidping.io",
        { deviceCode: "dc", userCode: "", verificationUri: "", verificationUriComplete: "", expiresIn: 8, interval: 5 },
        {
          fetcher: fetcher([{ status: 400, body: { error: "authorization_pending" } }]),
          sleep: async (ms) => {
            clock += ms;
          },
          now: () => clock,
        },
      ),
      (error: DeviceFlowError) => error.code === "expired_token",
    );
  });

  it("keeps a path and query when moving a link to another origin", () => {
    assert.equal(
      onServer("https://ping.acme.com", "/d/device?user_code=A"),
      "https://ping.acme.com/d/device?user_code=A",
    );
  });
});
