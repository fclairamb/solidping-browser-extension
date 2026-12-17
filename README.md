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

## Releasing

PR titles are conventional commits. release-please keeps a `chore(release): vX.Y.Z` PR open; merging it
creates the GitHub release, and the release workflow attaches the zip and submits it to the Chrome Web Store.

One-time setup (the API cannot create an item, so the first version is uploaded by hand):

1. In Google Cloud, enable the Chrome Web Store API, create a service account and a JSON key for it.
2. In the [Developer Dashboard](https://chrome.google.com/webstore/devconsole), Account: add the service
   account email.
3. In the repository settings: secret `CWS_SERVICE_ACCOUNT_JSON` (the JSON key), variables `CWS_PUBLISHER_ID`
   (Publisher > Settings) and `CWS_EXTENSION_ID` (the item id).

To publish an existing release again: run the Release Please workflow by hand with its tag.

## License

MIT
