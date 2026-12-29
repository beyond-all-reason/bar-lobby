<!--
SPDX-FileCopyrightText: 2025 The BAR Lobby Authors

SPDX-License-Identifier: CC0-1.0
-->

# BAR Lobby

BAR Lobby is a new WIP lobby for the RTS game [Beyond All Reason](https://www.beyondallreason.info/). It hopes to boldly go where no Spring client has gone before, providing a more streamlined experience, with good visuals and UX being high priority. The ultimate goal of BAR Lobby is to replace all other lobbies when it comes to playing BAR. If a significant amount of people don't wish to use it because of reasons such as functionality or speed, then this project is going very wrong.

![image](https://user-images.githubusercontent.com/1434248/223881325-bb8ac4f5-ed14-4ad8-ad33-970781cf3089.png)

## Project Status

BAR Lobby is a work-in-progress and actively developed project. We are currently working towards milestones defined in the [wiki/Roadmap](https://github.com/beyond-all-reason/bar-lobby/wiki/Roadmap).

BAR Lobby is an important part of [BAR's Steam Roadmap](https://www.beyondallreason.info/development/steam-release), and there is a lot of other work in other places that support this development. Please take a look at the [infrastructure documentation](https://beyond-all-reason.github.io/infrastructure/new_client/) for details on how BAR Lobby fits into the rest of the system.

## Releases

Pre-release builds are available on the [GitHub releases page](https://github.com/beyond-all-reason/bar-lobby/releases). The lobby auto-updates when a new version is published.

Release builds include Sigstore [build provenance attestations](https://github.com/beyond-all-reason/bar-lobby/attestations). You can verify a downloaded file with the [GitHub CLI](https://cli.github.com/) (or `cosign`):

```bash
gh attestation verify <file> --repo beyond-all-reason/bar-lobby --signer-workflow beyond-all-reason/bar-lobby/.github/workflows/release.yml
```

Every commit on the `master` branch is also built. To download an installer of this development version:

1. Sign in to GitHub.
2. Go to the [Build workflow on `master`](https://github.com/beyond-all-reason/bar-lobby/actions/workflows/build.yml?query=branch%3Amaster) and pick the latest run.
3. Download from the "Artifacts" section at the bottom of the run page.

## Functionality and Goals

- Provide functionality for everything related to BAR. Campaigns, Missions, Multiplayer, Replays etc
- Simple and intuitive codebase, lots of documentation for contributing
- Steam integration, automatic account creation and login
- Smooth, seamless, fully integrated downloads. Content should be preloaded when sensible
- Communicate entirely via Teiserver's new protocol, [Tachyon](https://github.com/beyond-all-reason/tachyon). No support for the legacy SpringLobbyProtocol
- TLS only, no unencrypted comms

## Contributing

Please take a look at the [contributing guide](CONTRIBUTING.md) to learn how to help the project.

## Development

### Primary Tech Stack

- [Electron](https://www.electronjs.org/)
- [Vue 3](https://v3.vuejs.org/)
- [TypeScript](https://www.typescriptlang.org/)
- [SCSS](https://sass-lang.com/)
- [PrimeVue Components](https://primevue.org/datatable)

### Recommended Environment

It is highly recommended to use [VSCode](https://code.visualstudio.com/) for development, as it provides full, built-in TypeScript support, as well as useful extensions such as [ESLint](https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint) and [Vue - Official (previously Volar)](https://marketplace.visualstudio.com/items?itemName=vue.volar).

### Requirements

- [Node.js 26.15.1](https://nodejs.org/en/download/)

We recommend tools management software like [NVM](https://github.com/nvm-sh/nvm) or [mise-en-place](https://mise.jdx.dev/) for installation of the correct node version.
Make sure you use **the right node.js version**, check `engines.node` in [`package.json`](./package.json) for the source of truth.

### Local Development

```bash
npm install
npm start
```

If you change node.js version, you **need** to re-run `npm install`.

The first `npm start` downloads the Electron binary, so it takes a little longer than later starts.

npm asks for a decision on every dependency with an install script. If you add one and npm warns that it is "not yet covered by allowScripts", run `npm install-scripts deny <package>`, or `npm install-scripts approve <package>` if the package needs its script to work. Commit the resulting `allowScripts` entry in `package.json` with the dependency.

### Project Structure

```
.
├──buildResources   # used by electron-builder
├──schemas
│  └──content       # JSON Schemas for singleplayer content, and its format's README
├──src
│  ├──main
│  │  ├──main.ts
│  │  └──...
│  ├──preload
│  │  ├──preload.ts
│  │  └──...
│  └──renderer      # with vue
│     ├──public     # (optional) publicDir for renderer
│     ├──index.ts
│     ├──index.html
│     └──...
├──tools            # development scripts, such as validate-content and start:multi
├──electron-builder.ts
├──electron.vite.config.ts
├──package.json
└──...
```

- [**Main process**](https://www.electronjs.org/docs/latest/tutorial/process-model#the-main-process)
    - Runs in a Node.js environment and has access to Node.js APIs
    - Anything requiring access to the operating system or Node.js APIs needs to live here
- [**Preload script**](https://www.electronjs.org/docs/latest/tutorial/process-model#preload-scripts)
    - Runs in a Node.js environment
    - Defines global objects that can be used in the renderer
    - Handles communication between the main and renderer processes
        - Uses Electron's ipcMain and ipcRenderer modules for inter-process communication (IPC).
- [**Renderer process**](https://www.electronjs.org/docs/latest/tutorial/process-model#the-renderer-process)
    - Runs in a web environment and has **no** direct access to Node.js APIs

### Commands

- `npm start`
    - Runs `electron-forge` in `development` mode
    - **renderer** runs with Hot Module Replacement (HMR)
    - **main** and **preload** are directly bundled to `.vite/build`
- `npm run start:multi [count] [config.json]`
    - Builds once, then starts `count` clients (2 by default), each in its own terminal with its own state and assets folders (`state`, `state-2`, … and `assets`, `assets-2`, …)
    - An optional client config, such as `configs/server5.json`, is passed to every client. A launch profiles file, such as `configs/launch-profiles.json`, offers ready-made setups to pick from instead
    - Useful for testing multiplayer, or several setups side by side
- `npm run preview`
    - Runs `electron-forge` in `production` mode, and runs electron
    - **main**, **preload**, and **renderer** are bundled to `.vite/build`
    - This is useful for validating the `production` build without packaging the app
- `npm run checks`
    - Runs the type checks, the linter, the format check and the other checks a pull request has to pass
- `npm run lint`
    - Runs ESLint
- `npm run format`
    - Formats every file with Prettier
- `npm test`
    - Runs the unit tests. See [TESTING.md](TESTING.md) for these and the end-to-end tests
- `npm run generate-i18n-assets` (run when modifying source translation files)
    - Generates transformed asset files for translations in `src/renderer/assets/languages`
- `npm run validate-content -- <content root> [--bundle <assets folder>] [--allow-dev]`
    - Checks a singleplayer content folder with the client's own loader, and lists every problem
    - `--bundle` also checks the content against what an install ships: its engine, game and maps
    - See [the content README](schemas/content/README.md#what-the-schemas-dont-check)
- `npm run generate-content-schemas` (run when modifying `src/shared/content/schema`)
    - Regenerates the JSON Schemas in `schemas/content` that content authors use
    - `npm run checks` fails if they are out of date

The commands for packaging the client and building installers are in [Building and releasing](docs/building-and-releasing.md).

### Singleplayer content

Campaigns, scenarios and tutorials are read from content folders. Their format, the JSON Schemas for editing them, mission archives, maps, and how to try content in the client are documented in [schemas/content/README.md](schemas/content/README.md), the source of truth for the format.

### Multiplayer

You can start multiple separate instances by overriding the assets and/or state location using env variables:

```
BAR_STATE_PATH=state-2 npm start
BAR_ASSETS_PATH=assets-3 BAR_STATE_PATH=state-3 npm start
```

Other overrides, for development only (ignored by a packaged build):

- `BAR_EDITION=steam` runs the client as the Steam edition
- `BAR_CONTENT_PATH=<folder>` reads official singleplayer content from a folder (Steam edition only)
- `BAR_CUSTOM_CONTENT_PATH=<folder>` reads custom singleplayer content from a folder
- `BAR_BRANDING_PATH=<folder>` reads the branding pack from a folder instead of `<assets>/branding`

At time of writing, the [production server (server4)](https://server4.beyondallreason.info/) isn't setup for the new client. You need
to enable dev mode in the settings, and then, in the dev settings, choose [server5](https://server5.beyondallreason.info/) which is closer to the production
server, or the [dev server](https://lobby-server-dev.beyondallreason.dev/) where you can create test accounts.

### Branding pack

An install can replace parts of the client's look, such as its logos, backgrounds, intro and theme, with files in `<assets>/branding`. See [Branding pack](docs/branding.md) for the files and their formats.

### Steam

The Steam edition needs Valve's Steam library, which is not in this repository. Without it, the edition logs a warning and runs without Steam. See [Steam edition](docs/steam.md) for how to develop against Steam.

**Never commit the Steamworks SDK or any of its files.**

### Building and releasing

See [Building and releasing](docs/building-and-releasing.md) for how the client is packaged, and how maintainers cut a release.

## License

[![REUSE status](https://api.reuse.software/badge/github.com/beyond-all-reason/bar-lobby)](https://api.reuse.software/info/github.com/beyond-all-reason/bar-lobby)

Please see the [LICENSE.md](LICENSE.md) file for details on the license of this project.
