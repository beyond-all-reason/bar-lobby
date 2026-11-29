// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import fs from "fs";
import { createRequire } from "module";
import { app } from "electron";
import type { SteamworksSDK } from "steamworks-ffi-node";
import { steamApiLibraryPath, steamworksDir } from "@main/steam/steam-paths";

export type Steamworks = SteamworksSDK;
export type SteamworksModule = typeof import("steamworks-ffi-node");

// Required rather than imported: the relaunch check runs before the single-instance lock, where nothing
// can be awaited, and the standalone edition must never load the library or Koffi at all.
export function requireSteamworks(): SteamworksModule {
    return createRequire(import.meta.url)("steamworks-ffi-node");
}

export type SteamLoad = { status: "loaded"; module: SteamworksModule; steam: Steamworks; libraryPath: string } | { status: "library_missing"; libraryPath: string | undefined };

/**
 * Points the wrapper at Valve's library, after checking the file is there: the wrapper reports a missing
 * library with a page of setup advice meant for its own developers, not for a player's log.
 */
export function loadSteamworks(): SteamLoad {
    const dir = steamworksDir({ isPackaged: app.isPackaged, resourcesPath: process.resourcesPath, appPath: app.getAppPath() });
    const libraryPath = steamApiLibraryPath(dir, process.platform);
    if (!libraryPath || !fs.existsSync(libraryPath)) {
        return { status: "library_missing", libraryPath };
    }

    const module = requireSteamworks();
    // TODO: getInstance() also loads the wrapper's overlay add-on (prebuilds/<platform>-<arch>/steam-overlay.node),
    // which we never use, and every platform's prebuild ships in our packages. Revisit with the SDK review.
    const steam = module.SteamworksSDK.getInstance();
    steam.setSdkPath(dir);

    return { status: "loaded", module, steam, libraryPath };
}
