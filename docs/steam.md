<!--
SPDX-FileCopyrightText: 2026 The BAR Lobby Authors

SPDX-License-Identifier: CC0-1.0
-->

# Steam edition

The Steam edition talks to the Steam client through [steamworks-ffi-node](https://github.com/ArtyProf/steamworks-ffi-node), pinned to an exact version. It needs Valve's Steam library, which Valve's licence allows us to ship with the client but not to publish, so it is not in this repository: the private Steam build adds it. Without the library, the Steam edition logs a warning and runs without Steam.

## Developing against Steam

If you are on the Steam team:

1. Download the Steamworks SDK from the Steamworks partner site, at the version in `steamworksSdkVersion` in [`package.json`](../package.json). The library must match the version the pinned steamworks-ffi-node is built for.
2. Copy its `redistributable_bin/win64` and/or `redistributable_bin/linux64` folders into `steamworks/redistributable_bin/` at the root of your checkout.
3. With the Steam client running and logged in, start the client with the App ID of Beyond All Reason:

    ```
    BAR_EDITION=steam SteamAppId=2948540 npm start
    ```

4. In dev mode, the Steam tab of the debug view shows what the client sees, and can request a Web API ticket.

**Never commit the SDK or any of its files.** The `steamworks/` folder and the library file names are gitignored, and `npm run checks` and CI fail if one is committed anyway.

## Starting outside Steam

A packaged Steam build started outside Steam asks Steam to start it instead, and exits. It does so before taking the single-instance lock, so the copy Steam starts does not find the lock still held by the copy that is exiting. Development builds never relaunch.

## Steam Cloud

Steam syncs a player's saves and settings with Auto-Cloud: it downloads the files before the client starts and uploads them after it exits. The client has no sync code. It only keeps everything that should sync in one folder per Steam account, `<state>/saves/<SteamID64>/`, and nothing else in it. `getSyncedPath` in [`app.ts`](../src/main/config/app.ts) and the functions below it define that folder.

The other half is set on the Steamworks partner site, under App Admin → Steam Cloud. **Changing a synced path or file extension means changing both**, or players stop syncing without any error. These are the settings the client is written for:

| Setting                                  | Value                |
| ---------------------------------------- | -------------------- |
| Byte quota per user                      | `524288000` (500 MB) |
| Number of files allowed per user         | `1000`               |
| Shared cloud APP ID                      | `0`                  |
| Enable cloud support for developers only | unticked             |
| Dynamic Cloud Sync                       | off                  |

Root Paths:

| Root                | Subdirectory                           | Pattern  | OS                 | Recursive |
| ------------------- | -------------------------------------- | -------- | ------------------ | --------- |
| `WinAppDataRoaming` | `BeyondAllReason/saves/{64BitSteamID}` | `*.json` | `[Cross-Platform]` | Yes       |
| `WinAppDataRoaming` | `BeyondAllReason/saves/{64BitSteamID}` | `*.ssf`  | `[Cross-Platform]` | Yes       |

Root Overrides:

| Original Root       | OS    | New Root    | Add/Replace Path | Replace Path |
| ------------------- | ----- | ----------- | ---------------- | ------------ |
| `WinAppDataRoaming` | Linux | `LinuxHome` | `.local/state`   | Off          |

- **Quota:** nearly all of it is for `.ssf` files, the engine saves of missions left part way. They are several MB each, and there is at most one per campaign, scenario or tutorial.
- **Lobby preferences:** `settings/lobby.json` holds volumes, language, skip intro, favorite maps and the replay filter, and only those the player changed. It doesn't exist until one is, so starting the client on a new computer never makes a file that conflicts with the one in Cloud. Server choice and automatic login stay on each computer.
- **Files that can't be used:** a settings file that is broken, or written by a newer client, is left alone rather than reset, since Steam would copy the reset to the player's other computers. The log says so.
- **What must stay out of the folder:** logins, and anything about one computer, such as display and graphics settings. Those are in `config/` and `profiles/`.
- **Moved state folder:** if `XDG_STATE_HOME` or `BAR_STATE_PATH` puts the state folder somewhere else, Steam doesn't find it. A packaged client logs a warning when that happens.
- **Is it on?** The client logs whether the player has Steam Cloud on, and the Steam tab of the debug view shows it. Steam's own record is `logs/cloud_log.txt` in the Steam folder.
- **Development builds** keep their state in the checkout, so they never sync.
