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
