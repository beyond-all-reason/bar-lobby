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
- TLS only, no unencypted comms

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

### Build & Publish

- [`electron-forge`](https://www.electronforge.io/config/plugins/vite)
    - Builds the app with a pre-configured Vite setup for Electron apps
    - This intentionally does not include `electron` or any other `node_modules` dependencies in the build
        - Dependencies get added to the package by `electron-builder` with ASAR
        - Note: apps that only have CJS exports need to be included in the build, e.g. `glob-promise`
- [`electron-builder`](https://www.electron.build/)
    - Packages Electron app for distribution
        - Configured for Windows NSIS installer and Linux AppImage
    - Handles publishing updates
        - Auto-updates TBD

### Commands

- `npm start`
    - Runs `electron-forge` in `development` mode
    - **renderer** runs with Hot Module Replacement (HMR)
    - **main** and **preload** are directly bundled to `.vite/build`
- `npm run start:multi [count] [config.json]`
    - Builds once, then starts `count` clients (2 by default), each in its own terminal with its own state and assets folders (`state`, `state-2`, … and `assets`, `assets-2`, …)
    - An optional client config, such as `configs/server5.json`, is passed to every client. A launch profiles file, such as `configs/launch-profiles.json`, offers ready-made setups to pick from instead
    - Useful for testing multiplayer, or several setups side by side
- `npm run package`
    - Runs `electron-forge` in `production` mode
    - **renderer** is bundled to `.vite/renderer`
    - **main** and **preload** are bundled to `.vite/build`
    - This should be run before any of the `npm run build` commands below.
- `npm run preview`
    - Runs `electron-forge` in `production` mode, and runs electron
    - **main**, **preload**, and **renderer** are bundled to `.vite/build`
    - This is useful for validating the `production` build without packaging the app
- `npm run build:win`
    - Runs `npm run build` and `electron-builder`, building for Windows
    - Outputs NSIS installer in `dist`
- `npm run buildall:win`
    - Runs `npm run package` then runs `npm run build:win`.
- `npm run build:linux`
    - Runs `npm run build` and `electron-builder`, building for Linux
    - Outputs AppImage executable in `dist`
- `npm run buildall:linux`
    - Runs `npm run package` then runs `npm run build:linux`.
- `npm run build:unpack`
    - Runs `npm run build` and `electron-builder`, building an unpackaged directory
    - Outputs the unpacked contents in `dist`
    - Useful for testing
- `npm run dev-cert` (optional and only for Windows development)
    - Runs `electron-builder` to create a self-signed cert for Windows apps.
    - After selecting "None" in the pop-up, a cert file should be created called `BAR Team.pfx`
    - Then run `npm run build:win:dev-cert` to build a signed Windows installer
- `npm run generate-i18n-assets` (run when modifying source translation files)
    - Generates transformed asset files for translations in `src/renderer/assets/languages`
- `npm run validate-content -- <content root> [--bundle <assets folder>] [--allow-dev]`
    - Checks a singleplayer content folder with the client's own loader, and lists every problem
    - `--bundle` also checks the content against what an install ships: its engine, game and maps
    - See [the content README](schemas/content/README.md#what-the-schemas-dont-check)
- `npm run generate-content-schemas` (run when modifying `src/shared/content/schema`)
    - Regenerates the JSON Schemas in `schemas/content` that content authors use
    - `npm run checks` fails if they are out of date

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

### Branding pack

An install can replace parts of the client's look with files in `<assets>/branding`. Whatever assembles the install's content puts them there, as the Steam bundling does. Every file is optional, and anything missing keeps the bundled default, so a client without the folder looks as it always has. The pack applies on any edition.

| File                                 | Replaces                                                       |
| ------------------------------------ | -------------------------------------------------------------- |
| `logo-full.svg` / `.webp` / `.png`   | The full logo on the title screen, home page and profile pages |
| `logo-mark.svg` / `.webp` / `.png`   | The navbar logo                                                |
| `window-icon.png`                    | The window icon (the executable's own icon is set at build)    |
| `backgrounds/*.jpg/.jpeg/.png/.webp` | The set the app background is picked from, if there is any     |
| `intro/*.mp4/.webm`                  | The startup intro: every clip, played one after another        |
| `theme.json`                         | The client's design tokens, entry by entry (see below)         |
| `fonts/*.woff2/.ttf/.otf`            | Nothing: these fonts are added to the bundled ones             |
| `textures/*.png/.webp/.jpg/.jpeg`    | Nothing: art some kit parts draw with, asked for by file name  |
| `missions/<campaign>/<mission>/`     | Nothing: material a mission's screens show (see below)         |

Where a slot has several extensions present, the first listed wins. A folder's files are taken in name order, with numbers compared as numbers, so `1-publisher.mp4`, `2-studio.mp4`, `10-game.mp4` play in that order. A click skips the whole intro, as does the "skip intro" setting. Other files are ignored. Campaign, scenario and tutorial art and text are not branding: they come with the content itself. The one exception is the `missions` folder, which adds to what a campaign mission's screens show.

A texture is asked for by its file name without the extension. `textures/pearl-<planet id>.png`, or with another of the textures' extensions, is that planet's picture on the pearls of the mission timeline: a small square picture, 128 to 256 pixels across, of the whole planet filling the square, which the client cuts to a disc. A mission's planet is the one its `place` names (see below), or else the one `planets/placements.json` has for it. A pearl whose planet has no picture, or whose mission has no planet, keeps its plain disc.

`theme.json` holds `{ "tokens": { "--token-name": "value" } }`, new values for the custom properties in `src/renderer/styles/_tokens.scss`, and font files are named `Family-weight-style`, like `Some Font-400-normal.woff2`. Each theme entry is checked on its own and logged if rejected: the name must be a lowercase custom property, and the value at most 200 characters of letters, digits, spaces and `# % . , ( ) / + * - _ "` that calls no function other than `rgb`, `rgba`, `hsl`, `hsla`, `color-mix`, `calc`, `var`, `min`, `max`, `clamp`, `linear-gradient` and `radial-gradient`, so a theme cannot make the client fetch anything.

The `missions` folder holds presentation material for campaign missions, which their content has no place for: one folder per campaign, named by the campaign id, and in it one folder per mission, named by the mission id, holding a `mission.json`. Every part is optional and a screen draws only the parts that are there, so a mission without a folder looks as it does without a pack.

| In `mission.json`              | Shown                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------ |
| `version`                      | Required: `1`. A file with a higher version is left alone                      |
| `place`                        | The `planet`, and optionally the `site`, the planet scene shows the mission at |
| `briefing.actors`, `.runSheet` | The briefing's conversation: who is in it, and its frames in order             |
| `briefing.objectives`          | The briefing's objectives                                                      |
| `briefing.intel`               | The intel `picture` and its `caption`                                          |
| `briefing.arsenal`             | The units the mission introduces, each a `name` and optionally an `icon`       |
| `debrief.actors`, `.runSheet`  | The debrief's conversation                                                     |
| `debrief.battleReport`         | The battle report `picture` and its `caption`                                  |
| `results.codex`, `.defeatTip`  | What a victory adds to the codex, and a tip shown after a defeat               |

An actor is an `id`, a `name` and optionally a `portrait`. A frame names its `actor` and gives the `text` spoken, and optionally a `sound` played while the line is on show (at the sound effects volume) and a `picture` shown in the intel or battle report picture's place meanwhile. A campaign folder may hold a `campaign.json` with a `version`, the `actors` every mission of the campaign can name, and a `place` for its missions that name none. A `place` here wins over the same entry in `planets/placements.json`, which is still read.

A `campaign.json` may also announce its campaign as one that is not ready yet, with an `upcoming` entry: a `title` (at most 60 characters), and optionally a `kicker` (60), a `pitch` (240), a `status` line (120), the label of a `button` that cannot be pressed (32), a small `mark` picture shown beside the kicker, and a `picture` for the right-hand half of the screen. Campaign select then shows it on its right-hand half, dimmed, beside the one campaign there is to play, for as long as the entry is there. The entry is what locks the campaign: content the install already has for it is not listed, and neither is a campaign the pack has no folder for, such as a test campaign. Take the entry out to open the campaign. Every word of it is the pack's and is shown as plain text; the folder needs nothing else in it.

A picture (`.png`, `.jpg`, `.jpeg`, `.webp`, `.svg`) or a sound (`.ogg`, `.mp3`, `.wav`) is named by its path from the folder of the file that names it, or from the top of the pack after `pack:`, as in `pack:missions/_shared/portrait.png`. A folder whose name starts with `_` is never read as a campaign or a mission, so it can hold files several missions share. A text is the words themselves, or a key of the `language/<locale>.json` files in the mission's or the campaign's folder, which have the format of the content's own language files.

The files are checked strictly, as content is: a field the format does not have, a path that steps out of its folder, or a frame naming an actor nobody defined makes the file unusable, which costs that one mission its material and is logged in one line. A picture or sound that is not in the pack is left out and logged. The log says how many missions the pack has material for. The format and its limits are in `src/shared/mission-presentation.ts`.

At time of writing, the [production server (server4)](https://server4.beyondallreason.info/) isn't setup for the new client. You need
to enable dev mode in the settings, and then, in the dev settings, choose [server5](https://server5.beyondallreason.info/) which is closer to the production
server, or the [dev server](https://lobby-server-dev.beyondallreason.dev/) where you can create test accounts.

### Steam

The Steam edition talks to the Steam client through [steamworks-ffi-node](https://github.com/ArtyProf/steamworks-ffi-node), pinned to an exact version. It needs Valve's Steam library, which Valve's licence allows us to ship with the client but not to publish, so it is not in this repository: the private Steam build adds it. Without the library, the Steam edition logs a warning and runs without Steam.

To develop against Steam, if you are on the Steam team:

1. Download the Steamworks SDK from the Steamworks partner site, at the version in `steamworksSdkVersion` in `package.json`. The library must match the version the pinned steamworks-ffi-node is built for.
2. Copy its `redistributable_bin/win64` and/or `redistributable_bin/linux64` folders into `steamworks/redistributable_bin/` at the root of your checkout.
3. With the Steam client running and logged in, start the client as Spacewar, Valve's test app:

    ```
    BAR_EDITION=steam SteamAppId=480 npm start
    ```

4. In dev mode, the Steam tab of the debug view shows what the client sees, and can request a Web API ticket.

**Never commit the SDK or any of its files.** The `steamworks/` folder and the library file names are gitignored, and `npm run checks` and CI fail if one is committed anyway.

A packaged Steam build started outside Steam asks Steam to start it instead, and exits. It does so before taking the single-instance lock, so the copy Steam starts does not find the lock still held by the copy that is exiting. Development builds never relaunch.

### Releasing

Only repository maintainers can push `v*` tags and cut releases. From a clean, up-to-date `master` or release branch branch:

```bash
npm version <patch|minor|major|x.y.z>
git push --follow-tags
```

`npm version` updates `package.json` and `package-lock.json`, commits the bump, and creates a `v<version>` tag. `git push --follow-tags` pushes both the commit and the tag (specify the upstream remote explicitly if your `master` branch tracks a fork).

Pushing the `v*` tag triggers the [Release workflow](.github/workflows/release.yml), which builds the signed Windows installer and Linux AppImage and attaches them to a draft release on the [GitHub releases page](https://github.com/beyond-all-reason/bar-lobby/releases). Review the notes and publish the draft once the workflow completes.

### License

[![REUSE status](https://api.reuse.software/badge/github.com/beyond-all-reason/bar-lobby)](https://api.reuse.software/info/github.com/beyond-all-reason/bar-lobby)

Please see the [LICENSE.md](LICENSE.md) file for details on the license of this project.
