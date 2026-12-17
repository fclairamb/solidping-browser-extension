// Options page: account, badge mode, refresh period, notifications.

import { normalizeUrl, SolidPingClient } from "./lib/client.ts";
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

function show(message: string, kind: "ok" | "error" | "" = ""): void {
  status.textContent = message;
  status.className = kind;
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
 * before any await, or Chrome refuses it for lack of a user gesture.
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
      show(`Chrome did not allow access to ${settings.serverUrl}.`, "error");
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
      show(`Chrome did not allow access to ${settings.serverUrl}.`, "error");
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
  updateTokensLink();
})();
