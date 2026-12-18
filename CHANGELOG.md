# Changelog

## [0.4.0](https://github.com/fclairamb/solidping-chrome/compare/v0.3.1...v0.4.0) (2026-12-18)

### Features

- the extension now runs on Firefox too: the same code builds a Firefox add-on, published to addons.mozilla.org alongside the Chrome Web Store at each release. One-click Connect on Firefox needs a SolidPing server that accepts the Firefox callback; older servers fall back to the device flow ([#22](https://github.com/fclairamb/solidping-chrome/issues/22)) ([f46d27c](https://github.com/fclairamb/solidping-chrome/commit/f46d27cbf96a26e3215a5a6ab61f439e622e4523))

## [0.3.1](https://github.com/fclairamb/solidping-chrome/compare/v0.3.0...v0.3.1) (2026-12-18)

### Bug Fixes

- the extension is published to the Chrome Web Store again: the release job now gets its store token straight from the service account key, which fixes the `PERMISSION_DENIED` that blocked the v0.2.0 and v0.3.0 uploads ([#19](https://github.com/fclairamb/solidping-chrome/issues/19)) ([711e085](https://github.com/fclairamb/solidping-chrome/commit/711e085d8ff74a78a7d59b45efe6f0310b74d1d3))

## [0.3.0](https://github.com/fclairamb/solidping-chrome/compare/v0.2.0...v0.3.0) (2026-12-18)

### Features

- one-click **Connect to SolidPing**: approve the extension in a SolidPing window and it gets its token, with no code to compare and no polling (needs SolidPing v0.71; older servers fall back to the approval-tab flow of 0.2.0). Adds the `identity` permission, which shows no install warning ([#11](https://github.com/fclairamb/solidping-chrome/issues/11)) ([c072a60](https://github.com/fclairamb/solidping-chrome/commit/c072a60f0e0da847fc9572c316b692e219d4cda1))

## [0.2.0](https://github.com/fclairamb/solidping-chrome/compare/v0.1.0...v0.2.0) (2026-12-18)

### Features

- sign in with your SolidPing account instead of pasting an API token ([#7](https://github.com/fclairamb/solidping-chrome/issues/7)) ([5ad8eee](https://github.com/fclairamb/solidping-chrome/commit/5ad8eee43cef7116f29e28f43ec879df3e449087), [3dbcbf0](https://github.com/fclairamb/solidping-chrome/commit/3dbcbf0b92d9a8b947259954d00076f7777eed10))
- SolidPing Chrome extension ([#1](https://github.com/fclairamb/solidping-chrome/issues/1)) ([b0e5f5c](https://github.com/fclairamb/solidping-chrome/commit/b0e5f5c482337b39b07fb5e6b83a9c1c06b0a111))
