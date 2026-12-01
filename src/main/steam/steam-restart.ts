// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { app } from "electron";
import { EDITION_FEATURES, STEAM_APP_ID_FROM_METADATA } from "@main/config/edition";
import { loadSteamworks } from "@main/steam/steam-loader";

/**
 * A packaged Steam build started outside Steam asks Steam to start it instead. True means Steam is starting
 * another copy and this one must exit without taking the single-instance lock, or Steam's copy could find
 * the lock still held and be the one to exit.
 *
 * It runs before the log file is opened, so it writes to the console only.
 */
export function relaunchedThroughSteam(): boolean {
    // Steam sets SteamAppId on everything it launches, and a development build has no App ID of its own.
    if (!EDITION_FEATURES.steamApi || !app.isPackaged || process.env.SteamAppId || STEAM_APP_ID_FROM_METADATA === undefined) {
        return false;
    }

    try {
        const load = loadSteamworks();
        if (load.status !== "loaded") {
            console.warn(`Steam library not found at ${load.libraryPath}; not relaunching through Steam`);
            return false;
        }
        if (load.steam.restartAppIfNecessary(STEAM_APP_ID_FROM_METADATA)) {
            console.log("Started outside Steam; Steam is starting the client instead");
            return true;
        }
    } catch (err) {
        console.warn("Could not check whether to relaunch through Steam, continuing without:", err);
    }

    return false;
}
