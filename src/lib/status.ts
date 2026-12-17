// What the toolbar shows: pure functions of the last fetched summary.

import type { Check, Incident } from "./types.ts";

export type BadgeMode = "incidents" | "checks";

export interface Summary {
  /** When the data was fetched (ms since epoch). */
  fetchedAt: number;
  organization: string;
  dashboardUrl: string;
  incidents: Incident[];
  /** Every check (checks mode, or once the popup or the omnibox asked for them). */
  checks: Check[];
  failing: Check[];
  /** Enabled checks; undefined when the checks were not fetched. */
  total?: number;
}

export type Level = "ok" | "warning" | "critical" | "unknown";

export interface Badge {
  level: Level;
  text: string;
  color: string;
  title: string;
  /** One line for the popup header. */
  summary: string;
}

export const COLORS: Record<Level, string> = {
  ok: "#16a34a",
  warning: "#ea580c",
  critical: "#dc2626",
  unknown: "#6b7280",
};

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function badgeCount(count: number): string {
  return count > 99 ? "99+" : String(count);
}

function make(level: Level, text: string, summary: string): Badge {
  return { level, text, color: COLORS[level], title: `SolidPing: ${summary}`, summary };
}

/**
 * Incidents mode (default): green without open incident, orange when every open
 * incident is acknowledged, red when one is not; the badge holds the count.
 */
export function incidentsBadge(summary: Summary): Badge {
  const open = summary.incidents.length;
  const unacknowledged = summary.incidents.filter((i) => !i.acknowledgedAt).length;
  if (open === 0) return make("ok", "✓", "No open incident");
  const text = `${plural(open, "open incident")}, ${unacknowledged ? `${unacknowledged} not acknowledged` : "all acknowledged"}`;
  return make(unacknowledged > 0 ? "critical" : "warning", badgeCount(open), text);
}

/**
 * Checks mode: the badge holds the number of failing checks; red when a check has
 * an open incident, orange when checks fail without one, green when all are up.
 */
export function checksBadge(summary: Summary): Badge {
  const failing = summary.failing.length;
  const open = summary.incidents.length;
  if (failing === 0 && open === 0) return make("ok", "✓", `All ${summary.total ?? 0} checks are up`);
  const parts = [plural(failing, "failing check")];
  if (open) parts.push(plural(open, "open incident"));
  return make(open > 0 ? "critical" : "warning", badgeCount(failing || open), parts.join(", "));
}

export function computeBadge(mode: BadgeMode, summary: Summary | undefined, error?: string): Badge {
  if (error) return make("unknown", "!", error);
  // No data yet must not read as "all good".
  if (!summary) return make("unknown", "", "Loading…");
  return mode === "checks" ? checksBadge(summary) : incidentsBadge(summary);
}

export interface IncidentChange {
  kind: "opened" | "resolved";
  incident: Incident;
}

/**
 * Incidents that appeared or disappeared between two fetches. The first fetch
 * (previous undefined) yields nothing, so starting the browser does not flood
 * the notification center.
 */
export function diffIncidents(previous: Incident[] | undefined, current: Incident[]): IncidentChange[] {
  if (!previous) return [];
  const before = new Map(previous.map((i) => [i.uid, i]));
  const now = new Set(current.map((i) => i.uid));
  const changes: IncidentChange[] = [];
  for (const incident of current) {
    if (!before.has(incident.uid)) changes.push({ kind: "opened", incident });
  }
  for (const incident of previous) {
    if (!now.has(incident.uid)) changes.push({ kind: "resolved", incident });
  }
  return changes;
}

/** What the service worker keeps in chrome.storage.session for the popup. */
export interface State {
  summary?: Summary;
  error?: string;
  badge: Badge;
  /** Server + organization the summary belongs to. */
  account?: string;
}
