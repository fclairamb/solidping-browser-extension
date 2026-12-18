// Options page: account, badge mode, refresh period, notifications.

import { normalizeUrl, SolidPingClient } from "./lib/client.ts";
import {
  codeFromRedirect,
  createPkce,
  exchangeCode,
  startConnect,
  startDeviceFlow,
  waitForToken,
} from "./lib/device.ts";
import {
  DEFAULT_SERVER_URL,
  loadSettings,
  originPattern,
  REFRESH_CHOICES,
  type Settings,
  saveSettings,
} from "./lib/settings.ts";

const form = document.getElementById("form") as HTMLFormElement;
const status = document.getElementById("status") as HTMLElement;
const select = form.elements.namedItem("refreshMinutes") as HTMLSelectElement;
const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement;

for (const choice of REFRESH_CHOICES) {
  select.append(new Option(choice.title, String(choice.value)));
}

function show(message: string, kind: "ok" | "error" | "" = "", target: HTMLElement = status): void {
  target.textContent = message;
  target.className = kind;
}

function read(): Settings {
  const data = new FormData(form);
  return {
    apiToken: String(data.get("apiToken") ?? "").trim(),
    serverUrl: normalizeUrl(String(data.get("serverUrl") ?? "")),
    organization: String(data.get("organization") ?? "").trim(),
    badgeMode: data.get("badgeMode") === "checks" ? "checks" : "incidents",
    refreshMinutes: Number(data.get("refreshMinutes")),
    notifications: input("notifications").checked,
  };
}

function updateTokensLink(): void {
  const base = normalizeUrl(input("serverUrl").value || DEFAULT_SERVER_URL);
  const org = input("organization").value.trim();
  (document.getElementById("tokensLink") as HTMLAnchorElement).href = org
    ? `${base}/d/orgs/${encodeURIComponent(org)}/account/tokens`
    : `${base}/d/`;
}

/**
 * Asks for access to a self-hosted server. Must run inside the click handler,
 * before any await, or the browser refuses it for lack of a user gesture.
 */
function requestAccess(serverUrl: string): Promise<boolean> {
  let pattern: string;
  try {
    pattern = originPattern(serverUrl);
  } catch {
    return Promise.resolve(false);
  }
  return chrome.permissions.request({ origins: [pattern] });
}

async function testConnection(settings: Settings): Promise<string> {
  const client = new SolidPingClient({
    serverUrl: settings.serverUrl,
    token: settings.apiToken,
    organization: settings.organization,
  });
  const me = await client.me();
  const org = await client.organization();
  const incidents = await client.listIncidents("active");
  return `Connected as ${me.user.email} to ${org}: ${incidents.length} open incident(s).`;
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const settings = read();
  const access = requestAccess(settings.serverUrl);
  void (async () => {
    if (!(await access)) {
      show(`The browser did not allow access to ${settings.serverUrl}.`, "error");
      return;
    }
    await saveSettings(settings);
    show("Saved. Checking the connection…");
    try {
      show(`Saved. ${await testConnection(settings)}`, "ok");
    } catch (error) {
      show(`Saved, but: ${(error as Error).message}`, "error");
    }
  })();
});

document.getElementById("test")?.addEventListener("click", () => {
  const settings = read();
  const access = requestAccess(settings.serverUrl);
  void (async () => {
    if (!(await access)) {
      show(`The browser did not allow access to ${settings.serverUrl}.`, "error");
      return;
    }
    show("Checking…");
    try {
      show(await testConnection(settings), "ok");
    } catch (error) {
      show((error as Error).message, "error");
    }
  })();
});

// Connect: approve in SolidPing, no token to copy (device flow, redirect mode when the server has it).

const signIn = document.getElementById("signIn") as HTMLButtonElement;
const cancelSignIn = document.getElementById("cancelSignIn") as HTMLButtonElement;
const signInStatus = document.getElementById("signInStatus") as HTMLElement;
let signInAbort: AbortController | undefined;

function signingIn(on: boolean): void {
  signIn.disabled = on;
  cancelSignIn.hidden = !on;
}

signIn.addEventListener("click", () => {
  const serverUrl = normalizeUrl(input("serverUrl").value);
  const access = requestAccess(serverUrl);
  const abort = new AbortController();
  signInAbort = abort;
  signingIn(true);
  void (async () => {
    let approvalTab: number | undefined;
    try {
      if (!(await access)) {
        throw new Error(`The browser did not allow access to ${serverUrl}.`);
      }
      show("Contacting SolidPing…", "", signInStatus);
      const pkce = await createPkce();
      const connect = await startConnect(serverUrl, chrome.identity.getRedirectURL(), pkce.challenge);
      let token: string;
      if (connect?.redirect) {
        // SolidPing v0.71+: approve in a window that closes by itself.
        cancelSignIn.hidden = true;
        show("Approve the connection in the SolidPing window.", "", signInStatus);
        let redirected: string | undefined;
        try {
          redirected = await chrome.identity.launchWebAuthFlow({
            url: connect.auth.verificationUriComplete,
            interactive: true,
          });
        } catch {
          redirected = undefined;
        }
        if (!redirected) throw new Error("The SolidPing window was closed before the connection was approved.");
        const code = codeFromRedirect(redirected, connect.auth.userCode);
        token = await exchangeCode(serverUrl, connect.auth.deviceCode, code, pkce.verifier);
      } else {
        // An older server: approve in a tab, compare the code, and poll.
        const auth = connect?.auth ?? (await startDeviceFlow(serverUrl));
        approvalTab = (await chrome.tabs.create({ url: auth.verificationUriComplete })).id;
        signInStatus.replaceChildren(
          "Approve the request in the tab that opened. Code: ",
          Object.assign(document.createElement("span"), { className: "code", textContent: auth.userCode }),
        );
        signInStatus.className = "";
        token = await waitForToken(serverUrl, auth, { signal: abort.signal });
      }
      input("serverUrl").value = serverUrl;
      input("apiToken").value = token;
      input("organization").value = "";
      const settings = read();
      await saveSettings(settings);
      if (approvalTab !== undefined) {
        await chrome.tabs.remove(approvalTab).catch(() => undefined);
        approvalTab = undefined;
      }
      const self = await chrome.tabs.getCurrent();
      if (self?.id !== undefined) await chrome.tabs.update(self.id, { active: true });
      show("Connected. Checking the connection…", "", signInStatus);
      show(await testConnection(settings), "ok", signInStatus);
      updateTokensLink();
    } catch (error) {
      show((error as Error).message, "error", signInStatus);
    } finally {
      if (signInAbort === abort) signInAbort = undefined;
      signingIn(false);
    }
  })();
});

cancelSignIn.addEventListener("click", () => signInAbort?.abort());

input("serverUrl").addEventListener("input", updateTokensLink);
input("organization").addEventListener("input", updateTokensLink);

void (async () => {
  const settings = await loadSettings();
  input("apiToken").value = settings.apiToken;
  input("serverUrl").value = settings.serverUrl;
  input("organization").value = settings.organization;
  (form.querySelector(`input[name="badgeMode"][value="${settings.badgeMode}"]`) as HTMLInputElement).checked = true;
  select.value = String(settings.refreshMinutes);
  input("notifications").checked = settings.notifications;
  // Someone who pasted a token, or chose an organization, keeps seeing it.
  (document.getElementById("manual") as HTMLDetailsElement).open = Boolean(settings.organization);
  if (settings.apiToken) {
    void testConnection(settings).then(
      (message) => show(message, "ok", signInStatus),
      (error: Error) => show(`${error.message}. Connect again.`, "error", signInStatus),
    );
  }
  updateTokensLink();
})();
