// Pure formatting helpers, shared with the Raycast extension (solidping-raycast).

import type { Check, CheckStatus, Incident } from "./types.ts";

export const STATUS_LABELS: Record<string, string> = {
  up: "Up",
  down: "Down",
  degraded: "Degraded",
  warning: "Warning",
  validating: "Validating",
  created: "Pending",
  stale: "No Data",
  paused: "Paused",
};

/** Status shown for a check: a disabled check is "paused" whatever its last status. */
export function displayStatus(check: Pick<Check, "status" | "enabled">): CheckStatus {
  if (!check.enabled) return "paused";
  return (check.status || "created").toLowerCase();
}

export function statusLabel(status: string): string {
  return STATUS_LABELS[status.toLowerCase()] ?? capitalize(status);
}

/** True when the check needs attention (down, degraded or warning). */
export function isFailing(check: Pick<Check, "status" | "enabled">): boolean {
  return ["down", "degraded", "warning"].includes(displayStatus(check));
}

/** What a check watches: its URL, host[:port] or domain. */
export function checkTarget(check: Pick<Check, "config" | "targetHost">): string {
  const config = check.config ?? {};
  for (const key of ["url", "domain", "host"]) {
    const value = config[key];
    if (typeof value === "string" && value) {
      if (key === "host" && config.port) return `${value}:${config.port}`;
      return value;
    }
  }
  return check.targetHost ?? "";
}

export function incidentTitle(incident: Incident): string {
  return incident.checkName || incident.title || incident.checkSlug || `Incident #${incident.number ?? ""}`;
}

export function capitalize(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

/** "3 min ago", "2 h ago", "4 d ago". */
export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "";
  const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (Number.isNaN(seconds)) return "";
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return `${Math.floor(seconds / 86400)} d ago`;
}

/**
 * Checks matching every word of the query (name, slug, target, type, labels),
 * failing ones first, then by name.
 */
export function searchChecks(checks: Check[], query: string): Check[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = checks.filter((check) => {
    if (!words.length) return true;
    const haystack = [
      check.name,
      check.slug,
      checkTarget(check),
      check.type,
      ...Object.entries(check.labels ?? {}).map(([k, v]) => `${k}:${v}`),
    ]
      .join(" ")
      .toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
  return matches.sort((a, b) => {
    const fa = isFailing(a) ? 0 : 1;
    const fb = isFailing(b) ? 0 : 1;
    return fa - fb || a.name.localeCompare(b.name);
  });
}
