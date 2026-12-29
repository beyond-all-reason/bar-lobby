<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: CC0-1.0
-->

# Building and releasing

## Tools

- [`electron-forge`](https://www.electronforge.io/config/plugins/vite)
    - Builds the app with a pre-configured Vite setup for Electron apps
    - This intentionally does not include `electron` or any other `node_modules` dependencies in the build
        - Dependencies get added to the package by `electron-builder` with ASAR
        - Note: apps that only have CJS exports need to be included in the build, e.g. `glob-promise`
- [`electron-builder`](https://www.electron.build/)
    - Packages Electron app for distribution
        - Configured for Windows NSIS installer and Linux AppImage
    - Handles publishing updates
        - Installed clients update themselves with `electron-updater`, from the GitHub releases

## Commands

- `npm run package`
    - Runs `electron-forge` in `production` mode
    - **renderer** is bundled to `.vite/renderer`
    - **main** and **preload** are bundled to `.vite/build`
    - This should be run before any of the `npm run build` commands below.
- `npm run build:win`
    - Runs `electron-builder`, building for Windows
    - Outputs NSIS installer in `dist`
- `npm run buildall:win`
    - Runs `npm run package` then runs `npm run build:win`.
- `npm run build:linux`
    - Runs `electron-builder`, building for Linux
    - Outputs AppImage executable in `dist`
- `npm run buildall:linux`
    - Runs `npm run package` then runs `npm run build:linux`.
- `npm run build:unpack`
    - Runs `electron-builder`, building an unpackaged directory
    - Outputs the unpacked contents in `dist`
    - Useful for testing
- `npm run dev-cert` (optional and only for Windows development)
    - Runs `electron-builder` to create a self-signed cert for Windows apps.
    - After selecting "None" in the pop-up, a cert file should be created called `BAR Team.pfx`
    - Then run `npm run build:win:dev-cert` to build a signed Windows installer

## Releasing

Only repository maintainers can push `v*` tags and cut releases. From a clean, up-to-date `master` or release branch:

```bash
npm version <patch|minor|major|x.y.z>
git push --follow-tags
```

`npm version` updates `package.json` and `package-lock.json`, commits the bump, and creates a `v<version>` tag. `git push --follow-tags` pushes both the commit and the tag (specify the upstream remote explicitly if your `master` branch tracks a fork).

Pushing the `v*` tag triggers the [Release workflow](../.github/workflows/release.yml), which builds the signed Windows installer and Linux AppImage and attaches them to a draft release on the [GitHub releases page](https://github.com/beyond-all-reason/bar-lobby/releases). Review the notes and publish the draft once the workflow completes.
