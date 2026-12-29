// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import path from "path";
import fs from "fs";
import { env } from "process";
import { app } from "electron";
import { homedir } from "os";
import { Type, Static } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import { EDITION, EDITION_FEATURES } from "@main/config/edition";
import type { ContentRoot } from "@shared/content/singleplayer";

// Should be the same as `productName` in electron-builder.ts
// and in workaround in installer.nsh.
export const APP_NAME = "BeyondAllReason";

/**
 * The function returns default base directories for the application data.
 *
 * There are multiple different installation methods of lobby:
 * - Windows installer
 * - Linux AppImage
 * - Linux Flatpak
 * - Windows/Linux development setup
 * - Windows/Linux Steam (see edition.ts)
 * - Maybe in the future Windows/Linux portable distribution
 *
 * For now we try to categorize the data into 3 categories:
 * - Application binary: AppImage file, installed location on Windows, etc.
 *   We don't really control this, but can use it as base location for some
 *   platforms.
 * - Game assets: It's the engine, maps, game files that are rather static
 *   aren't per-user.
 * - State files: It's combination of configuration, replays, logs, caches,
 *   IndexedDB and other per user configuration.
 *
 * It's hard to split the state files into more categories that have well
 * defined standard locations under Linux (cache, config) because Electron
 * and Recoil engine don't support it: that data is mixed together.
 *
 * In short, simplifying the logic, we put data into:
 * - Under development (npm run start):
 *   - Assets: ./assets
 *   - State: ./state
 * - Windows:
 *   - Assets: AppData\Local\Programs\BeyondAllReason\assets
 *   - State: AppData\Roaming\BeyondAllReason
 * - Linux:
 *   - Assets: ~/.local/share/BeyondAllReason
 *   - State: ~/.local/state/BeyondAllReason
 * - Steam, Windows and Linux:
 *   - Assets: <install dir>/assets, read-only: Steam installs, patches and
 *     verifies it, so content we download goes under the state dir instead.
 *   - State: the same as the standalone client on that platform, so a player
 *     moving between editions keeps their settings and replays. Maps the
 *     standalone client downloaded stay in its assets dir, which Steam does
 *     not read, so they have to be downloaded again.
 */
function getDefaultLocations(): { state: string; assets: string } {
    // We separate the development installation from production installation
    // in the system.
    if (!app.isPackaged) {
        return {
            assets: path.join(process.cwd(), "assets"),
            state: path.join(process.cwd(), "state"),
        };
    }
    if (process.platform === "win32") {
        // With the default electron builder, under user install, this
        // directory is `%LOCALAPPDATA%\Programs\${productName}`.
        // We don't build the path ourselves but depend on the location of
        // main executable.
        const appplicationBinaryDir = path.dirname(app.getPath("exe"));
        const appData = env.APPDATA || path.join(homedir(), "AppData", "Roaming");
        return {
            assets: path.join(appplicationBinaryDir, "assets"),
            state: path.join(appData, APP_NAME),
        };
    }
    const xdgStateHome = process.env.XDG_STATE_HOME || path.join(homedir(), ".local/state");
    const xdgDataHome = process.env.XDG_DATA_HOME || path.join(homedir(), ".local/share");
    return {
        // The `assets` prefix isn't really needed under Linux, but we add
        // it for consistency.
        assets: EDITION_FEATURES.assetsBesideExecutable ? path.join(path.dirname(app.getPath("exe")), "assets") : path.join(xdgDataHome, APP_NAME, "assets"),
        state: path.join(xdgStateHome, APP_NAME),
    };
}

export function setAssetsPath(p: string) {
    ASSETS_PATH = path.resolve(p);
}

export function getAssetsPath() {
    return ASSETS_PATH;
}

const defaultLocations = getDefaultLocations();
// Allow overriding the paths using env variables.
let ASSETS_PATH: string = path.resolve(process.env.BAR_ASSETS_PATH || defaultLocations.assets);
export const STATE_PATH = path.resolve(process.env.BAR_STATE_PATH || defaultLocations.state);

// We set the `userData` property for Electron to also create files in correct
// locations, not only our own code.
app.setPath("userData", STATE_PATH);

console.log(`EDITION: ${EDITION}`);
console.log(`ASSETS_PATH: ${ASSETS_PATH}`);
console.log(`STATE_PATH: ${STATE_PATH}`);

export const CONFIG_PATH = path.join(STATE_PATH, "config");

// Logging configuration
export const LOGS_PATH = path.join(STATE_PATH, "logs");
const LogLevelSchema = Type.String({ pattern: "^(fatal|error|warn|info|debug|trace|silent)$" });
const formattedLogLevel: Static<typeof LogLevelSchema> = (process.env.BAR_LOG_LEVEL ?? "info").toLowerCase();
const isValidLogLevel = Value.Check(LogLevelSchema, formattedLogLevel);
if (!isValidLogLevel) {
    console.warn(`Invalid BAR_LOG_LEVEL: ${process.env.BAR_LOG_LEVEL}. Using default log level: info. Valid values are: fatal, error, warn, info, debug, trace, silent.`);
}
export const LOG_LEVEL = isValidLogLevel ? formattedLogLevel : "info";

// We will point engine at ASSETS_PATH as a base data directory to only read
// data from, and at WRITE_DATA_PATH as data directory it can write to.
export const WRITE_DATA_PATH = path.join(STATE_PATH, "data");

export const getEnginePath = () => path.join(ASSETS_PATH, "engine");
export const getPackagePath = () => path.join(ASSETS_PATH, "packages");
export const getPoolPath = () => path.join(ASSETS_PATH, "pool");
export const getRapidIndexPath = () => path.join(ASSETS_PATH, "rapid");
export const getMapsPaths = (): readonly string[] => [path.join(WRITE_DATA_PATH, "maps"), path.join(ASSETS_PATH, "maps")];
export const getGamePaths = (): readonly string[] => [path.join(WRITE_DATA_PATH, "games"), path.join(ASSETS_PATH, "games")];
export const REPLAYS_PATH = path.join(WRITE_DATA_PATH, "demos");

/**
 * Where singleplayer content is read from, one root per source the edition reads. Official content is the
 * content depot a Steam install ships in its assets. Custom content is the player's own.
 *
 * Saved progress is keyed by each root's `rootId`, so a root keeps its id for good once it has shipped
 * content. A further official root, such as a DLC depot, gets a fixed id of its own.
 *
 * As with BAR_EDITION, the overrides only work from `npm start`.
 */
export function getContentRoots(): ContentRoot[] {
    const override = (name: "BAR_CONTENT_PATH" | "BAR_CUSTOM_CONTENT_PATH") => (app.isPackaged ? undefined : process.env[name]);
    const roots: ContentRoot[] = [];
    if (EDITION_FEATURES.officialContent) {
        roots.push({ source: "official", rootId: "official", path: path.resolve(override("BAR_CONTENT_PATH") || path.join(ASSETS_PATH, "content")) });
    }
    if (EDITION_FEATURES.customContent) {
        roots.push({ source: "custom", rootId: "custom", path: path.resolve(override("BAR_CUSTOM_CONTENT_PATH") || path.join(STATE_PATH, "content")) });
    }

    return roots;
}

/**
 * Where content this client acquires itself lands. pr-downloader lays it out under the root the same way
 * either way, and the engine already searches both roots.
 */
export const getContentWriteRoot = () => (EDITION_FEATURES.assetsReadOnly ? WRITE_DATA_PATH : ASSETS_PATH);

// Map directories whose files are ours to delete.
export const getRemovableMapsPaths = (): readonly string[] => (EDITION_FEATURES.assetsReadOnly ? [path.join(WRITE_DATA_PATH, "maps")] : getMapsPaths());

/**
 * Everything Steam Cloud syncs for one profile: small JSON files holding no paths or machine-specific
 * values, and the engine saves of suspended missions, several MB each, one per item at most. With Auto-Cloud
 * that is the patterns `*.json` and `*.ssf`, recursive, in `WinAppDataRoaming` + `BeyondAllReason/saves/{64BitSteamID}`,
 * with a quota that allows for the engine saves. On Linux STATE_PATH is under XDG_STATE_HOME, which Steam has no root
 * for, so that either assumes the default `LinuxHome` + `.local/state/...` or goes through the
 * ISteamRemoteStorage API, which only needs the file names and contents.
 *
 * Steam accounts sharing one OS user share this state dir, and Auto-Cloud uploads every matching file it
 * finds, so each Steam account has a profile of its own, named by its SteamID64 so the folder matches
 * Auto-Cloud's root token. Everything else, and the standalone edition, uses the `local` profile. The profile
 * is fixed once at startup, before any of these paths is read.
 */
export const LOCAL_PROFILE_ID = "local";
let profileId = LOCAL_PROFILE_ID;
export const getProfileId = () => profileId;
export function setProfileId(id: string) {
    profileId = id;
}
export const getSyncedPath = (id = getProfileId()) => path.join(STATE_PATH, "saves", id);

// Saved singleplayer progress, one file per item played.
export const getSavesPath = (id = getProfileId()) => path.join(getSyncedPath(id), "singleplayer");
// Missions saved in game and left part way, one per item at most.
export const getSuspendedMissionsPath = () => path.join(getSyncedPath(), "missions");
// Where the engine writes every save, under the name the player gives it.
export const ENGINE_SAVES_PATH = path.join(WRITE_DATA_PATH, "Saves");
// Where the saves were before profiles; moved into the local profile at startup.
export const LEGACY_SAVES_PATH = path.join(STATE_PATH, "saves", "singleplayer");
// Settings files are named by what they hold, such as engine.json.
export const getSyncedSettingsPath = (id = getProfileId()) => path.join(getSyncedPath(id), "settings");

// A profile's own lobby files that are never synced, such as its preferences and stored login. The local
// profile's are CONFIG_PATH itself, where they were before profiles, beside the files every profile shares.
export const getProfileConfigPath = (id = getProfileId()) => (id === LOCAL_PROFILE_ID ? CONFIG_PATH : path.join(STATE_PATH, "profiles", id));

// Engine config files the client owns. Never synced.
export const ENGINE_CONFIG_PATH = path.join(STATE_PATH, "engine-config");
export const ENGINE_DEFAULTS_PATH = path.join(ENGINE_CONFIG_PATH, "defaults");
export const ENGINE_CONFIG_VARS_PATH = path.join(ENGINE_CONFIG_PATH, "config-vars");
// Config files for engine runs that must not touch the user's springsettings.cfg.
export const ENGINE_SCRATCH_PATH = path.join(ENGINE_CONFIG_PATH, "scratch");

// A data directory of its own for the mission archive a dev-mode launch rebuilds to depend on another game. Not
// the write directory, which every launch reads, and emptied before each rebuild.
export const DEV_MISSION_ARCHIVE_PATH = path.join(STATE_PATH, "dev-mission-archive");

// Tileset textures the dev-mode team game needs, unpacked once per release.
export const TEAM_TILESET_CACHE_PATH = path.join(STATE_PATH, "cache", "tilesets");

// Lobby specific cache path for scenario images. Maybe remove from here?
export const SCENARIO_IMAGE_PATH = path.join(STATE_PATH, "scenario-images");

/**
 * Get the path to the bundled CA certificate file for pr-downloader.
 * This is a workaround for a bug where pr-downloader's OpenSSL/curl doesn't
 * properly resolve certificates from the Windows certificate store on fresh
 * installations. On Linux, system certificates work fine and should be
 * preferred (they also support system-level MITM proxies).
 * See: https://github.com/beyond-all-reason/pr-downloader/issues/48
 */
export function getCaCertPath(): string | undefined {
    if (process.platform !== "win32") {
        return undefined;
    }
    if (!app.isPackaged) {
        const devPath = path.join(process.cwd(), "buildResources", "cacert.pem");
        return fs.existsSync(devPath) ? devPath : undefined;
    }
    const prodPath = path.join(process.resourcesPath, "cacert.pem");
    return fs.existsSync(prodPath) ? prodPath : undefined;
}
