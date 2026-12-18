# Chrome Web Store listing: SolidPing

**Category:** Developer Tools. **Language:** English.

**Summary (132 chars max):** Your SolidPing uptime at a glance: incident badge, check search, notifications.

**Description:**

SolidPing is an open-source uptime monitoring service. This extension puts its status in your Chrome toolbar.

- Toolbar badge: green when nothing is open, orange when every incident is acknowledged, red when one is not, with the number of open incidents. Or count the failing checks instead.
- Popup: the active incidents with Acknowledge and Resolve buttons, and every check, failing ones first. Type to search by name, URL or label; arrow keys and Enter to open.
- Desktop notifications when an incident opens or is resolved.
- Address bar: type "sp", then a check name.
- Works with the hosted service (solidping.io) and with your own SolidPing server.

Setup: click "Connect to SolidPing" in the options, pick the organization and approve in SolidPing. The access token it creates stays on this computer and is never synced. An API token can be pasted instead.

Source code: https://github.com/fclairamb/solidping-browser-extension

**Homepage:** https://solidping.io · **Support:** https://github.com/fclairamb/solidping-browser-extension/issues

## Privacy tab

- **Single purpose:** Show the status of a SolidPing monitoring account (open incidents, failing checks) in the toolbar, and let the user search checks and acknowledge or resolve incidents.
- **identity:** opens the SolidPing approval window of "Connect to SolidPing" (`chrome.identity.launchWebAuthFlow`) and receives the one-time code SolidPing sends back to the extension. No Google account is read.
- **storage:** keeps the user's settings (API token, server URL, display preferences) and the last fetched status.
- **alarms:** refreshes the status in the background at the interval the user picks (30 s to 15 min).
- **notifications:** tells the user when an incident opens or is resolved; can be turned off.
- **Host permission (solidping.io, optional other hosts):** calls the SolidPing API of the hosted service, or of the user's own SolidPing server, only after the user sets its URL and grants access.
- **Remote code:** No, all code is in the package.
- **Data usage:** Authentication information (the API token, stored locally, sent only to the user's SolidPing server). Not sold, not used for anything unrelated, not used for creditworthiness.
- **Privacy policy:** https://www.solidping.io/legal/chrome-extension

## Images

- Icon 128×128: in the package.
- Screenshots 1280×800: store-0-badge.png, store-1-popup.png, store-2-search.png, store-3-options.png
- Small promo tile 440×280: promo-440x280.png
