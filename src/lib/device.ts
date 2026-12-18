// Sign-in without a hand-made token: the OAuth 2.0 device authorization grant
// (RFC 8628) that SolidPing serves for `sp auth login`. The user approves the
// request in the dashboard and picks the organization; the server then hands
// out an organization-scoped personal access token.
//
// Connect (SolidPing v0.71+) is the redirect mode of that flow: the request
// carries the extension's callback (chrome.identity) and a PKCE challenge, the
// server sends a one-time code there on approval, and the extension exchanges
// it. No code to compare, no confirmation tick, no polling. An older server
// refuses the new fields, and the extension then polls as before.

import { normalizeUrl } from "./client.ts";

export const CLIENT_ID = "solidping-chrome";

/** True in the Firefox build: its pages are served from moz-extension:// URLs. */
export function isFirefox(protocol = globalThis.location?.protocol): boolean {
  return protocol === "moz-extension:";
}

/** The name the SolidPing consent page shows for an extension it does not know. */
export const CLIENT_NAME = isFirefox() ? "SolidPing for Firefox" : "SolidPing for Chrome";
const GRANT_TYPE = "urn:ietf:params:oauth:grant-type:device_code";

export interface DeviceAuthorization {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete: string;
  expiresIn: number;
  interval: number;
}

export class DeviceFlowError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "DeviceFlowError";
    this.code = code;
  }
}

type Fetch = typeof fetch;

async function post(
  fetcher: Fetch,
  url: string,
  body: unknown,
): Promise<{ status: number; data: Record<string, unknown> }> {
  let res: Response;
  try {
    res = await fetcher(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new DeviceFlowError("network", `Cannot reach ${new URL(url).origin}`);
  }
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    // An HTML error page, a proxy: handled by the status below.
  }
  return { status: res.status, data };
}

/**
 * Puts a link the server built on the origin the user typed: a server whose
 * configured base URL is internal (or left at its default) still gets a page
 * this browser can open.
 */
export function onServer(base: string, link: string): string {
  const url = new URL(link, base);
  return `${new URL(base).origin}${url.pathname}${url.search}`;
}

/** Asks the server for a device code and the page where the user approves it. */
export async function startDeviceFlow(serverUrl: string, fetcher: Fetch = fetch): Promise<DeviceAuthorization> {
  const base = normalizeUrl(serverUrl);
  const { status, data } = await post(fetcher, `${base}/api/v1/auth/device`, {
    clientName: CLIENT_NAME,
    clientId: CLIENT_ID,
  });
  if (status === 404) {
    throw new DeviceFlowError(
      "unsupported",
      "This SolidPing server is too old for sign-in: paste an API token instead.",
    );
  }
  if (status !== 200 || typeof data.device_code !== "string") {
    throw new DeviceFlowError(
      String(data.error ?? data.code ?? "server_error"),
      String(data.error_description ?? data.title ?? `The server answered HTTP ${status}`),
    );
  }
  const userCode = String(data.user_code ?? "");
  const verificationUri = onServer(base, String(data.verification_uri ?? "/d/device"));
  return {
    deviceCode: data.device_code,
    userCode,
    verificationUri,
    verificationUriComplete: data.verification_uri_complete
      ? onServer(base, String(data.verification_uri_complete))
      : `${verificationUri}?user_code=${encodeURIComponent(userCode)}`,
    expiresIn: Number(data.expires_in ?? 900),
    interval: Math.max(1, Number(data.interval ?? 5)),
  };
}

export type PollResult = { kind: "token"; token: string } | { kind: "pending" } | { kind: "slow_down" };

/** One poll of the token endpoint. Throws on a final answer that is not a token. */
export async function pollDeviceToken(
  serverUrl: string,
  deviceCode: string,
  fetcher: Fetch = fetch,
): Promise<PollResult> {
  const base = normalizeUrl(serverUrl);
  const { status, data } = await post(fetcher, `${base}/api/v1/auth/device/token`, {
    grant_type: GRANT_TYPE,
    device_code: deviceCode,
    client_id: CLIENT_ID,
  });
  if (status === 200 && typeof data.access_token === "string") {
    return { kind: "token", token: data.access_token };
  }
  switch (data.error) {
    case "authorization_pending":
      return { kind: "pending" };
    case "slow_down":
      return { kind: "slow_down" };
    case "access_denied":
      throw new DeviceFlowError("access_denied", "The sign-in was refused in SolidPing.");
    case "expired_token":
      throw new DeviceFlowError("expired_token", "The sign-in request expired. Start again.");
    default:
      throw new DeviceFlowError(
        String(data.error ?? "server_error"),
        String(data.error_description ?? `The server answered HTTP ${status}`),
      );
  }
}

export interface WaitOptions {
  fetcher?: Fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  signal?: AbortSignal;
}

/** Polls until the user approves, refuses, or the code expires. */
export async function waitForToken(
  serverUrl: string,
  auth: DeviceAuthorization,
  options: WaitOptions = {},
): Promise<string> {
  const fetcher = options.fetcher ?? fetch;
  const sleep =
    options.sleep ??
    ((ms: number) =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, ms);
        options.signal?.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
      }));
  const now = options.now ?? Date.now;
  const deadline = now() + auth.expiresIn * 1000;
  let interval = auth.interval;
  for (;;) {
    await sleep(interval * 1000);
    if (options.signal?.aborted) {
      throw new DeviceFlowError("cancelled", "Sign-in cancelled.");
    }
    if (now() >= deadline) break;
    const result = await pollDeviceToken(serverUrl, auth.deviceCode, fetcher);
    if (result.kind === "token") return result.token;
    if (result.kind === "slow_down") interval += 5;
  }
  throw new DeviceFlowError("expired_token", "The sign-in request expired. Start again.");
}

// Connect: the redirect mode.

export interface Pkce {
  verifier: string;
  challenge: string;
}

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** An RFC 7636 S256 verifier and its challenge. */
export async function createPkce(): Promise<Pkce> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: base64url(new Uint8Array(digest)) };
}

/**
 * Opens a redirect-mode request. Returns undefined when the server does not
 * know the redirect mode (or not this callback): the caller then falls back to
 * the polling flow.
 */
export async function startConnect(
  serverUrl: string,
  redirectUri: string,
  challenge: string,
  fetcher: Fetch = fetch,
): Promise<{ auth: DeviceAuthorization; redirect: boolean } | undefined> {
  const base = normalizeUrl(serverUrl);
  const { status, data } = await post(fetcher, `${base}/api/v1/auth/device`, {
    clientName: CLIENT_NAME,
    clientId: CLIENT_ID,
    redirectUri,
    codeChallenge: challenge,
  });
  if (status === 400 && data.error === "invalid_request") return undefined;
  if (status === 404) return undefined;
  if (status !== 200 || typeof data.device_code !== "string") {
    throw new DeviceFlowError(
      String(data.error ?? data.code ?? "server_error"),
      String(data.error_description ?? data.title ?? `The server answered HTTP ${status}`),
    );
  }
  const userCode = String(data.user_code ?? "");
  const verificationUri = onServer(base, String(data.verification_uri ?? "/d/device"));
  const complete = data.verification_uri_complete
    ? onServer(base, String(data.verification_uri_complete))
    : `${verificationUri}?user_code=${encodeURIComponent(userCode)}`;
  // A server without the redirect mode ignores the extra fields and opens a
  // classic request, which never sends a code: the server echoes redirect_uri
  // only when the request is in redirect mode, and otherwise the caller polls.
  return {
    auth: {
      deviceCode: data.device_code,
      userCode,
      verificationUri,
      verificationUriComplete: complete,
      expiresIn: Number(data.expires_in ?? 900),
      interval: Math.max(1, Number(data.interval ?? 5)),
    },
    redirect: data.redirect_uri === redirectUri,
  };
}

/** Reads the one-time code from the URL the approval window ended on. */
export function codeFromRedirect(redirected: string, userCode: string): string {
  const url = new URL(redirected);
  const error = url.searchParams.get("error");
  if (error === "access_denied") {
    throw new DeviceFlowError("access_denied", "The connection was refused in SolidPing.");
  }
  if (error) {
    throw new DeviceFlowError(error, url.searchParams.get("error_description") ?? "The connection failed.");
  }
  const code = url.searchParams.get("code");
  if (!code || url.searchParams.get("state") !== userCode) {
    throw new DeviceFlowError("invalid_grant", "SolidPing sent back an unexpected answer. Try again.");
  }
  return code;
}

/** Exchanges the one-time code for the token. */
export async function exchangeCode(
  serverUrl: string,
  deviceCode: string,
  code: string,
  verifier: string,
  fetcher: Fetch = fetch,
): Promise<string> {
  const base = normalizeUrl(serverUrl);
  const { status, data } = await post(fetcher, `${base}/api/v1/auth/device/token`, {
    grant_type: "authorization_code",
    device_code: deviceCode,
    code,
    code_verifier: verifier,
    client_id: CLIENT_ID,
  });
  if (status === 200 && typeof data.access_token === "string") return data.access_token;
  if (data.error === "access_denied") {
    throw new DeviceFlowError("access_denied", "The connection was refused in SolidPing.");
  }
  throw new DeviceFlowError(
    String(data.error ?? "server_error"),
    "SolidPing did not accept the connection. Try again.",
  );
}
