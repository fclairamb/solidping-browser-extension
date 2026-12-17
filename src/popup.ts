// Toolbar popup: status line, active incidents (acknowledge / resolve), check search.

import { SolidPingClient } from "./lib/client.ts";
import { checkTarget, displayStatus, incidentTitle, searchChecks, statusLabel, timeAgo } from "./lib/format.ts";
import { loadSettings } from "./lib/settings.ts";
import { COLORS, type State } from "./lib/status.ts";
import type { Check, Incident } from "./lib/types.ts";

const MAX_CHECKS = 50;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const content = $<HTMLElement>("content");
const search = $<HTMLInputElement>("search");
const refreshButton = $<HTMLButtonElement>("refresh");

let state: State | undefined;
let selected = 0;

/** Small element builder; text always goes through textContent. */
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Record<string, string>> = {},
  ...children: (Node | string | false | undefined)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined) continue;
    if (key === "class") el.className = value;
    else el.setAttribute(key, value);
  }
  for (const child of children) {
    if (child === false || child === undefined) continue;
    el.append(child);
  }
  return el;
}

function openUrl(url: string, event?: MouseEvent | KeyboardEvent): void {
  // Ctrl/Cmd-click opens in the background and keeps the popup open.
  const background = !!event && (event.ctrlKey || event.metaKey);
  void chrome.tabs.create({ url, active: !background });
  if (!background) window.close();
}

function link(url: string, ...children: (Node | string | false | undefined)[]): HTMLAnchorElement {
  const a = h("a", { class: "row", href: url }, ...children);
  a.addEventListener("click", (event) => {
    event.preventDefault();
    openUrl(url, event);
  });
  return a;
}

function checkRow(check: Check, dashboardUrl: string): HTMLAnchorElement {
  const status = displayStatus(check);
  return link(
    `${dashboardUrl}/checks/${check.uid}`,
    h("span", { class: `dot ${status}`, title: statusLabel(status) }),
    h(
      "span",
      { class: "row-text" },
      h("div", { class: "row-title" }, check.name),
      h("div", { class: "row-sub" }, checkTarget(check) || check.type),
    ),
    h("span", { class: "tag" }, statusLabel(status)),
  );
}

async function incidentAction(incident: Incident, action: "ack" | "resolve", button: HTMLButtonElement) {
  button.disabled = true;
  try {
    const settings = await loadSettings();
    const client = new SolidPingClient({
      serverUrl: settings.serverUrl,
      token: settings.apiToken,
      organization: settings.organization,
    });
    if (action === "ack") await client.acknowledgeIncident(incident.uid);
    else await client.resolveIncident(incident.uid);
    await requestRefresh();
  } catch (error) {
    button.disabled = false;
    button.title = (error as Error).message;
    button.textContent = "Failed";
  }
}

function incidentRow(incident: Incident, dashboardUrl: string): HTMLElement {
  const ack = h("button", { class: "btn", title: "Acknowledge" }, "Ack");
  ack.addEventListener("click", () => void incidentAction(incident, "ack", ack));
  const resolve = h("button", { class: "btn", title: "Resolve" }, "Resolve");
  resolve.addEventListener("click", () => void incidentAction(incident, "resolve", resolve));
  const row = link(
    `${dashboardUrl}/incidents/${incident.uid}`,
    h("span", { class: `dot ${incident.acknowledgedAt ? "degraded" : "down"}` }),
    h(
      "span",
      { class: "row-text" },
      h("div", { class: "row-title" }, incidentTitle(incident)),
      h(
        "div",
        { class: "row-sub" },
        [
          `Started ${timeAgo(incident.startedAt)}`,
          incident.acknowledgedAt ? "acknowledged" : undefined,
          incident.details?.failure_reason,
        ]
          .filter(Boolean)
          .join(" · "),
      ),
    ),
    h("span", { class: "actions" }, !incident.acknowledgedAt && ack, resolve),
  );
  // The buttons live inside the link: keep their clicks from opening it.
  for (const button of [ack, resolve]) {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
  }
  return row;
}

function renderHeader(): void {
  const badge = state?.badge;
  const summary = $<HTMLElement>("summary");
  summary.replaceChildren(
    h("span", { class: "dot", style: `background:${badge?.color ?? COLORS.unknown}` }),
    badge?.summary ?? "Loading…",
  );
  $<HTMLElement>("org").textContent = state?.summary
    ? `${state.summary.organization} · ${new URL(state.summary.dashboardUrl).host}`
    : "";
  $<HTMLElement>("updated").textContent = state?.summary
    ? `Updated ${timeAgo(new Date(state.summary.fetchedAt).toISOString())}`
    : "";
}

function render(): void {
  renderHeader();
  const nodes: Node[] = [];
  const summary = state?.summary;

  if (state?.error) {
    const optionsButton = h("button", { class: "btn" }, "Open options");
    optionsButton.addEventListener("click", () => void chrome.runtime.openOptionsPage());
    nodes.push(h("div", { class: "error" }, h("div", {}, state.error), optionsButton));
  }

  if (summary) {
    const query = search.value.trim();
    if (!query && summary.incidents.length) {
      nodes.push(h("h2", {}, `Active incidents (${summary.incidents.length})`));
      for (const incident of summary.incidents) nodes.push(incidentRow(incident, summary.dashboardUrl));
    }
    const matches = searchChecks(summary.checks, query);
    nodes.push(
      query
        ? h("h2", {}, "Checks matching ", h("span", { class: "query" }, `“${query}”`), ` (${matches.length})`)
        : h("h2", {}, `Checks (${matches.length})`),
    );
    if (!summary.checks.length) {
      nodes.push(h("div", { class: "empty" }, "Loading checks…"));
    } else if (!matches.length) {
      const all = link(`${summary.dashboardUrl}/checks?q=${encodeURIComponent(query)}`, "Search in SolidPing →");
      nodes.push(h("div", { class: "empty" }, "No check matches. "), all);
    } else {
      for (const check of matches.slice(0, MAX_CHECKS)) nodes.push(checkRow(check, summary.dashboardUrl));
      if (matches.length > MAX_CHECKS) {
        nodes.push(
          link(
            `${summary.dashboardUrl}/checks${query ? `?q=${encodeURIComponent(query)}` : ""}`,
            `All ${matches.length} checks in SolidPing →`,
          ),
        );
      }
    }
  } else if (!state?.error) {
    nodes.push(h("div", { class: "empty" }, "Loading…"));
  }

  content.replaceChildren(...nodes);
  highlight();
}

function rows(): HTMLAnchorElement[] {
  return [...content.querySelectorAll<HTMLAnchorElement>("a.row")];
}

function highlight(): void {
  const all = rows();
  selected = Math.min(selected, Math.max(0, all.length - 1));
  all.forEach((row, i) => {
    row.classList.toggle("selected", i === selected && search.value.trim() !== "");
  });
}

async function requestRefresh(): Promise<void> {
  refreshButton.classList.add("spin");
  try {
    await chrome.runtime.sendMessage({ type: "refresh", withChecks: true });
  } finally {
    refreshButton.classList.remove("spin");
  }
}

search.focus();

search.addEventListener("input", () => {
  selected = 0;
  render();
});

search.addEventListener("keydown", (event) => {
  const all = rows();
  if (event.key === "ArrowDown") {
    selected = Math.min(selected + 1, all.length - 1);
  } else if (event.key === "ArrowUp") {
    selected = Math.max(selected - 1, 0);
  } else if (event.key === "Enter") {
    const row = all[selected];
    if (row) openUrl(row.href, event);
    return;
  } else {
    return;
  }
  event.preventDefault();
  all.forEach((row, i) => {
    row.classList.toggle("selected", i === selected);
  });
  all[selected]?.scrollIntoView({ block: "nearest" });
});

refreshButton.addEventListener("click", () => void requestRefresh());
$<HTMLButtonElement>("options").addEventListener("click", () => void chrome.runtime.openOptionsPage());
$<HTMLAnchorElement>("dashboard").addEventListener("click", (event) => {
  event.preventDefault();
  if (state?.summary) openUrl(state.summary.dashboardUrl, event);
  else void chrome.runtime.openOptionsPage();
});

chrome.storage.session.onChanged.addListener((changes) => {
  if (changes.state) {
    state = changes.state.newValue as State | undefined;
    render();
  }
});

void (async () => {
  ({ state } = (await chrome.storage.session.get("state")) as { state?: State });
  render();
  await requestRefresh();
})();
