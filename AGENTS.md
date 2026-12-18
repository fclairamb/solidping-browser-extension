# AGENTS.md

Agent instructions for every coding agent. `CLAUDE.md` is a one-line `@AGENTS.md` stub: edit this file.

Browser extension (Manifest V3) for SolidPing (`../solidping`), built for Chrome and Firefox from the same code:
toolbar badge, popup with check search and incidents, notifications, `sp` omnibox keyword. It mirrors the Raycast extension (`fclairamb/solidping-raycast`):
same settings (token, URL, organization), same API calls, same status rules. Keep the two in step.

## Rules

- One code base for both browsers. Code calls the `chrome.*` namespace, which Firefox also provides. Browser
  differences go in the manifest overlay (`static/manifest.firefox.json`) or behind `isFirefox()`, never a fork.
- No runtime dependency and no framework: TypeScript bundled by esbuild into `dist/` (Chrome) and
  `dist-firefox/` (Firefox). Plain DOM, text always
  through `textContent` (never `innerHTML` with API data).
- `src/lib/` holds pure code (client, formatting, badge rules, settings), tested with `node:test` under Node's
  type stripping: no enums, no parameter properties, no namespaces, imports end in `.ts`.
- Permissions stay minimal: `storage`, `alarms`, `notifications`, `identity`, host `https://solidping.io/*`. A self-hosted
  server is an optional host permission requested from the options page.
- The API token lives in `chrome.storage.local` only (never `sync`), and is never logged.
- Never name a real company: use `acme`. PR titles are conventional commits.

## Commands

- `npm run build`: bundle into `dist/` (load it from `chrome://extensions`, Developer mode, Load unpacked).
- `npm run build:firefox`: bundle into `dist-firefox/` (`about:debugging`, This Firefox, Load Temporary Add-on).
- `npm run zip`: `solidping-chrome-<version>.zip` and `solidping-firefox-<version>.zip` (`-- --browser=X` for one).
- `npm run source`: the source archive addons.mozilla.org asks for.
- `npm run lint` (Biome and `tsc --noEmit`), `npm test` (unit tests).
- `npm run test:api`: every API call against a real server
  (`SOLIDPING_URL=http://localhost:4000 SOLIDPING_TOKEN=pat_... npm run test:api`; `SOLIDPING_WRITE=1` also
  acknowledges and resolves an incident: test servers only).

## Releasing

- Merge the `chore(release): vX.Y.Z` PR of release-please (`release-please.yml`): it bumps `package.json`
  (copied into `manifest.json` at build), tags `vX.Y.Z`, and the `chrome-web-store` job attaches the zip to the
  release, uploads it (`scripts/publish-cws.mjs`, Chrome Web Store API v2) and submits it for review. Own semver,
  never set the version by hand. Needs the secret `CWS_SERVICE_ACCOUNT_JSON` and the variables
  `CWS_PUBLISHER_ID`, `CWS_EXTENSION_ID` (see the workflow header). Re-run a tag with `workflow_dispatch`.
- The same release runs `firefox-add-ons`: it submits the Firefox zip and the source archive to
  addons.mozilla.org (`scripts/publish-amo.mjs`, API v5; it creates the add-on `browser-extension@solidping.io`
  the first time). Needs the secrets `AMO_JWT_ISSUER` and `AMO_JWT_SECRET`.
- The Chrome store listing (description, screenshots, privacy tab) is edited in the developer dashboard, not by
  the API. A new permission needs its justification there before the submit passes.
  Privacy policy: https://www.solidping.io/legal/chrome-extension.
