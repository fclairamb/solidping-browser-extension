# SolidPing browser extension

[SolidPing](https://solidping.io) is an open-source uptime monitoring service. This extension puts its status in
the toolbar of **Chrome** (and other Chromium browsers: Edge, Brave) and **Firefox**. One code base, two builds.

![Toolbar badge](docs/screenshots/toolbar-states.png)

## Features

- **Toolbar badge**, refreshed every minute (30 seconds to 15 minutes). Based on the **open incidents** by default:
  green without open incident, orange when every open incident is acknowledged, red when one is not, with the
  number of open incidents. Or based on the **failing checks**: the number of checks that are down, degraded or
  warning, red when one of them has an open incident, orange otherwise.
- **Popup**: the active incidents, with **Ack** and **Resolve** buttons, and every check, failing ones first. Type
  to search (name, URL or host, type, `label:value`), `↑` `↓` to move, `Enter` to open the check in SolidPing.
  `Ctrl`/`⌘`-click opens in the background and keeps the popup open.
- **Desktop notifications** when an incident opens or is resolved (one summary notification when more than three
  change at once). Click to open the incident. They can be turned off.
- **Address bar search**: type `sp`, then `Space` or `Tab`, then a check name.
- **Self-hosted servers**: set your server URL; the browser asks once to allow the extension to reach it.

| Popup                                          | Search                                       | Options                                  |
| ---------------------------------------------- | -------------------------------------------- | ---------------------------------------- |
| ![Popup](docs/screenshots/popup-incidents.png) | ![Search](docs/screenshots/popup-search.png) | ![Options](docs/screenshots/options.png) |

## Setup

1. Install the extension: the options page opens.
2. Set the URL if you host SolidPing yourself, then click **Connect to SolidPing**.
3. In the SolidPing window that opens, sign in if needed, pick the organization and click **Approve**. The window
   closes and the badge appears.
4. Pin the extension (puzzle icon, then the pin) to keep the badge in view.

Firefox needs version 142 or later.

| Connecting                                          | Approval in SolidPing                            |
| --------------------------------------------------- | ------------------------------------------------ |
| ![Connecting](docs/screenshots/connect-waiting.png) | ![Approve](docs/screenshots/connect-approve.png) |

Connect uses SolidPing's device authorization (the flow of `sp auth login`) with a redirect: SolidPing sends a
one-time code to the extension's own callback (`identity.launchWebAuthFlow`), and the extension exchanges it, with a PKCE
verifier, for a personal access token of the organization you picked. SolidPing emails you about it. When the token
expires (90 days), connect again.

A server older than SolidPing v0.71 has no redirect: the approval opens in a tab, with a code to compare and a
"I started this sign-in myself" tick, and the extension polls for the token. A server older than the device flow
takes an API token instead (**Use an API token instead** in the options, token created under
**Account > API Tokens**).

The token stays on this computer (`storage.local`, never synced) and acts with your permissions:
acknowledging or resolving an incident needs a role that allows it.

## Development

```sh
npm install
npm run build           # dist/: chrome://extensions, Developer mode, Load unpacked
npm run build:firefox   # dist-firefox/: about:debugging, This Firefox, Load Temporary Add-on (manifest.json)
npm run zip             # both store zips
npm run lint
npm test
SOLIDPING_URL=http://localhost:4000 SOLIDPING_TOKEN=pat_... npm run test:api
```

The two builds share the code. `static/manifest.json` is the Chrome manifest; `static/manifest.firefox.json`
overlays it for Firefox (background script instead of service worker, add-on ID, data collection declaration).

An unpacked build connects too: SolidPing accepts any extension, but since it only knows the published ones, its
approval page shows the build's extension ID under an "Unverified extension" warning.

![Unverified extension](docs/screenshots/connect-unverified.png)

## License

MIT
