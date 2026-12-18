// Service worker: polls SolidPing on an alarm, paints the toolbar badge, sends
// notifications on incident changes and answers the "sp" omnibox keyword.

import { SolidPingClient } from "./lib/client.ts";
import { checkTarget, displayStatus, incidentTitle, isFailing, searchChecks, statusLabel } from "./lib/format.ts";
import { loadSettings, type Settings } from "./lib/settings.ts";
import { computeBadge, diffIncidents, type State, type Summary } from "./lib/status.ts";
import type { Check, Incident } from "./lib/types.ts";

const ALARM = "refresh";
// Checks fetched for the omnibox are reused for this long.
const CHECKS_TTL_MS = 60_000;

function accountKey(settings: Settings): string {
  return `${settings.serverUrl}|${settings.organization}|${settings.apiToken.slice(0, 12)}`;
}

function clientFor(settings: Settings): SolidPingClient {
  return new SolidPingClient({
    serverUrl: settings.serverUrl,
    token: settings.apiToken,
    organization: settings.organization,
  });
}

async function paint(badge: State["badge"]): Promise<void> {
  await Promise.all([
    chrome.action.setBadgeText({ text: badge.text }),
    chrome.action.setBadgeBackgroundColor({ color: badge.color }),
    chrome.action.setBadgeTextColor?.({ color: "#ffffff" }),
    chrome.action.setTitle({ title: badge.title }),
  ]);
}

async function readState(): Promise<State | undefined> {
  const { state } = (await chrome.storage.session.get("state")) as { state?: State };
  return state;
}

async function writeState(state: State): Promise<void> {
  await chrome.storage.session.set({ state });
  await paint(state.badge);
}

let running: Promise<State> | undefined;

/** Fetches the summary and repaints the badge. Concurrent calls share one fetch. */
function refresh(withChecks = false): Promise<State> {
  running ??= doRefresh(withChecks).finally(() => {
    running = undefined;
  });
  return running;
}

async function doRefresh(withChecks: boolean): Promise<State> {
  const settings = await loadSettings();
  if (!settings.apiToken) {
    const state: State = {
      error: "Not signed in: open the options to sign in",
      badge: computeBadge(settings.badgeMode, undefined, "Not signed in: open the options to sign in"),
    };
    await writeState(state);
    return state;
  }

  const account = accountKey(settings);
  const previous = await readState();
  const sameAccount = previous?.account === account;
  const client = clientFor(settings);
  const wantChecks = withChecks || settings.badgeMode === "checks";

  try {
    const [organization, dashboardUrl, incidents, checks] = await Promise.all([
      client.organization(),
      client.dashboardUrl(),
      client.listIncidents("active"),
      wantChecks ? client.listChecks() : Promise.resolve(undefined),
    ]);
    // Incidents mode: keep the checks the popup or the omnibox fetched earlier.
    const keptChecks = checks ?? (sameAccount ? previous?.summary?.checks : undefined) ?? [];
    const summary: Summary = {
      fetchedAt: Date.now(),
      organization,
      dashboardUrl,
      incidents,
      checks: keptChecks,
      failing: keptChecks.filter(isFailing),
      total: checks || keptChecks.length ? keptChecks.filter((c) => c.enabled).length : undefined,
    };
    if (settings.notifications) {
      await notify(sameAccount ? previous?.summary?.incidents : undefined, incidents, dashboardUrl);
    }
    const state: State = { summary, account, badge: computeBadge(settings.badgeMode, summary) };
    await writeState(state);
    return state;
  } catch (error) {
    const message = (error as Error).message;
    // Keep the last data so the popup still lists it, under the error.
    const state: State = {
      summary: sameAccount ? previous?.summary : undefined,
      account,
      error: message,
      badge: computeBadge(settings.badgeMode, undefined, message),
    };
    await writeState(state);
    return state;
  }
}

// Notifications

async function notify(previous: Incident[] | undefined, current: Incident[], dashboardUrl: string): Promise<void> {
  const changes = diffIncidents(previous, current);
  // A burst (an outage hitting many checks) gets one notification, not twenty.
  if (changes.length > 3) {
    const opened = changes.filter((c) => c.kind === "opened").length;
    const resolved = changes.length - opened;
    await chrome.notifications.create(`dashboard|${dashboardUrl}/incidents`, {
      type: "basic",
      iconUrl: "icons/icon-128.png",
      title: "SolidPing",
      message: [opened && `${opened} new incidents`, resolved && `${resolved} resolved`].filter(Boolean).join(", "),
      priority: opened ? 2 : 0,
    });
    return;
  }
  for (const { kind, incident } of changes) {
    await chrome.notifications.create(`incident|${dashboardUrl}/incidents/${incident.uid}|${kind}`, {
      type: "basic",
      iconUrl: "icons/icon-128.png",
      title: kind === "opened" ? `Incident: ${incidentTitle(incident)}` : `Resolved: ${incidentTitle(incident)}`,
      message:
        kind === "opened"
          ? (incident.details?.failure_reason ?? "A new incident is open.")
          : "The incident is no longer open.",
      priority: kind === "opened" ? 2 : 0,
    });
  }
}

chrome.notifications.onClicked.addListener((id) => {
  const url = id.split("|")[1];
  if (url) void chrome.tabs.create({ url });
  void chrome.notifications.clear(id);
});

// Alarm

async function schedule(): Promise<void> {
  const settings = await loadSettings();
  await chrome.alarms.clear(ALARM);
  await chrome.alarms.create(ALARM, {
    periodInMinutes: settings.refreshMinutes,
    delayInMinutes: settings.refreshMinutes,
  });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) void refresh();
});

chrome.runtime.onInstalled.addListener((details) => {
  void schedule().then(() => refresh());
  if (details.reason === "install") void chrome.runtime.openOptionsPage();
});

chrome.runtime.onStartup.addListener(() => {
  void schedule().then(() => refresh());
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.settings) void schedule().then(() => refresh());
});

// Messages from the popup and the options page.
chrome.runtime.onMessage.addListener((message: { type?: string; withChecks?: boolean }, _sender, sendResponse) => {
  if (message?.type === "refresh") {
    refresh(message.withChecks).then(sendResponse, (error: Error) => sendResponse({ error: error.message }));
    return true;
  }
  return false;
});

// Omnibox: "sp <words>" lists the matching checks.

let omniboxChecks: { at: number; checks: Check[]; dashboardUrl: string } | undefined;

async function checksForOmnibox(): Promise<{ checks: Check[]; dashboardUrl: string }> {
  if (omniboxChecks && Date.now() - omniboxChecks.at < CHECKS_TTL_MS) return omniboxChecks;
  const state = await readState();
  if (state?.summary?.checks.length && Date.now() - state.summary.fetchedAt < CHECKS_TTL_MS) {
    omniboxChecks = { at: state.summary.fetchedAt, ...state.summary };
    return omniboxChecks;
  }
  const fresh = await refresh(true);
  if (!fresh.summary) throw new Error(fresh.error ?? "No data");
  omniboxChecks = { at: Date.now(), checks: fresh.summary.checks, dashboardUrl: fresh.summary.dashboardUrl };
  return omniboxChecks;
}

function xml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

chrome.omnibox.setDefaultSuggestion({ description: "Search SolidPing checks" });

chrome.omnibox.onInputChanged.addListener((text, suggest) => {
  checksForOmnibox()
    .then(({ checks, dashboardUrl }) => {
      const matches = searchChecks(checks, text).slice(0, 8);
      chrome.omnibox.setDefaultSuggestion({
        description: matches.length
          ? `Open <match>${xml(matches[0].name)}</match> <dim>(${xml(statusLabel(displayStatus(matches[0])))})</dim>`
          : `No check matches <match>${xml(text)}</match>: search in SolidPing`,
      });
      suggest(
        matches.slice(1).map((check) => ({
          content: `${dashboardUrl}/checks/${check.uid}`,
          description: `${xml(check.name)} <dim>${xml(statusLabel(displayStatus(check)))} · ${xml(checkTarget(check))}</dim>`,
        })),
      );
    })
    .catch((error: Error) => {
      chrome.omnibox.setDefaultSuggestion({ description: `SolidPing: ${xml(error.message)}` });
    });
});

chrome.omnibox.onInputEntered.addListener((text, disposition) => {
  void (async () => {
    let url: string;
    try {
      const { checks, dashboardUrl } = await checksForOmnibox();
      if (text.startsWith(`${dashboardUrl}/`)) {
        url = text;
      } else {
        const first = searchChecks(checks, text)[0];
        url = first ? `${dashboardUrl}/checks/${first.uid}` : `${dashboardUrl}/checks?q=${encodeURIComponent(text)}`;
      }
    } catch {
      url = chrome.runtime.getURL("options.html");
    }
    if (disposition === "currentTab") await chrome.tabs.update({ url });
    else await chrome.tabs.create({ url, active: disposition === "newForegroundTab" });
  })();
});
