// Extension settings, kept in chrome.storage.local (never synced: the token stays
// on this machine).

import { normalizeUrl } from "./client.ts";
import type { BadgeMode } from "./status.ts";

export interface Settings {
  apiToken: string;
  serverUrl: string;
  organization: string;
  badgeMode: BadgeMode;
  /** Refresh period, in minutes (browser alarms fire at most every 30 seconds). */
  refreshMinutes: number;
  notifications: boolean;
}

export const DEFAULT_SERVER_URL = "https://solidping.io";

export const DEFAULT_SETTINGS: Settings = {
  apiToken: "",
  serverUrl: DEFAULT_SERVER_URL,
  organization: "",
  badgeMode: "incidents",
  refreshMinutes: 1,
  notifications: true,
};

export const REFRESH_CHOICES: { value: number; title: string }[] = [
  { value: 0.5, title: "30 seconds" },
  { value: 1, title: "1 minute" },
  { value: 5, title: "5 minutes" },
  { value: 15, title: "15 minutes" },
];

export function withDefaults(stored: Partial<Settings>): Settings {
  const settings = { ...DEFAULT_SETTINGS, ...stored };
  settings.serverUrl = normalizeUrl(settings.serverUrl);
  if (settings.badgeMode !== "checks") settings.badgeMode = "incidents";
  if (!REFRESH_CHOICES.some((c) => c.value === settings.refreshMinutes)) settings.refreshMinutes = 1;
  return settings;
}

export async function loadSettings(): Promise<Settings> {
  const stored = (await chrome.storage.local.get("settings")) as { settings?: Partial<Settings> };
  return withDefaults(stored.settings ?? {});
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.local.set({ settings: withDefaults(settings) });
}

/** Host permission pattern for a server URL: "https://status.acme.com/*". */
export function originPattern(serverUrl: string): string {
  return `${new URL(normalizeUrl(serverUrl)).origin}/*`;
}
