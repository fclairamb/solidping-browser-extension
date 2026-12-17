# AGENTS.md

Agent instructions for every coding agent. `CLAUDE.md` is a one-line `@AGENTS.md` stub: edit this file.

Chrome extension (Manifest V3) for SolidPing (`../solidping`): toolbar badge, popup with check search and
incidents, notifications, `sp` omnibox keyword. It mirrors the Raycast extension (`fclairamb/solidping-raycast`):
same settings (token, URL, organization), same API calls, same status rules. Keep the two in step.

## Rules

- No runtime dependency and no framework: TypeScript bundled by esbuild into `dist/`. Plain DOM, text always
  through `textContent` (never `innerHTML` with API data).
- `src/lib/` holds pure code (client, formatting, badge rules, settings), tested with `node:test` under Node's
  type stripping: no enums, no parameter properties, no namespaces, imports end in `.ts`.
- Permissions stay minimal: `storage`, `alarms`, `notifications`, host `https://solidping.io/*`. A self-hosted
  server is an optional host permission requested from the options page.
- The API token lives in `chrome.storage.local` only (never `sync`), and is never logged.
- Never name a real company: use `acme`. PR titles are conventional commits.

## Commands

- `npm run build`: bundle into `dist/` (load it from `chrome://extensions`, Developer mode, Load unpacked).
- `npm run zip`: `solidping-chrome-<version>.zip` for the Chrome Web Store.
- Releases: release-please (version in `package.json`); a release runs `scripts/publish.mjs`, which uploads the
  zip to the Chrome Web Store (API v2) and submits it for review. See README, "Releasing".
- `npm run lint` (Biome and `tsc --noEmit`), `npm test` (unit tests).
- `npm run test:api`: every API call against a real server
  (`SOLIDPING_URL=http://localhost:4000 SOLIDPING_TOKEN=pat_... npm run test:api`; `SOLIDPING_WRITE=1` also
  acknowledges and resolves an incident: test servers only).
