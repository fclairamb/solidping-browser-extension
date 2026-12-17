# SolidPing for Chrome

[SolidPing](https://solidping.io) is an open-source uptime monitoring service. This extension puts its status in
the Chrome toolbar.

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
- **Self-hosted servers**: set your server URL; Chrome asks once to allow the extension to reach it.

| Popup                                          | Search                                       | Options                                  |
| ---------------------------------------------- | -------------------------------------------- | ---------------------------------------- |
| ![Popup](docs/screenshots/popup-incidents.png) | ![Search](docs/screenshots/popup-search.png) | ![Options](docs/screenshots/options.png) |

## Setup

1. Sign in to SolidPing (https://solidping.io, or your own server).
2. Open **Account > API Tokens** and click **Create Token**. Copy the token (it starts with `pat_` and is shown
   only once).
3. Install the extension: the options page opens. Paste the token, set the URL if you host SolidPing yourself,
   and click **Save**.
4. Pin the extension (puzzle icon, then the pin) to keep the badge in view.

The token stays on this computer (`chrome.storage.local`, never synced) and acts with your permissions:
acknowledging or resolving an incident needs a role that allows it.

## Development

```sh
npm install
npm run build   # dist/: chrome://extensions, Developer mode, Load unpacked
npm run lint
npm test
SOLIDPING_URL=http://localhost:4000 SOLIDPING_TOKEN=pat_... npm run test:api
```

## License

MIT
