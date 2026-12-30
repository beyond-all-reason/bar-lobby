// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import path from "path";
import { format } from "util";
import { app } from "electron";
import { getSteamCloudStatePath, STATE_PATH } from "@main/config/app";
import { EDITION_FEATURES, STEAM_APP_ID_FROM_METADATA, STEAMWORKS_SDK_VERSION } from "@main/config/edition";
import { settingsService } from "@main/services/settings.service";
import { loadSteamworks, type Steamworks, type SteamworksModule } from "@main/steam/steam-loader";
import { resolveSteamAppId } from "@main/steam/steam-paths";
import { ipcMain } from "@main/typed-ipc";
import { logger } from "@main/utils/logger";
import { overIpc } from "@main/utils/over-ipc";
import type { SteamCloudStatus, SteamStatus, SteamTicketCheck, SteamUnavailableReason } from "@shared/steam";

const log = logger("steam.service.ts");
const libraryLog = logger("steamworks");

// Valve's steam_api reference: "It's best to call this at >10Hz, the more time between calls, the more
// potential latency between receiving events or results from the Steamworks API." 20 Hz clears that, and is
// the rate steamworks-ffi-node itself polls at while it waits for a ticket. A call with nothing queued is
// close to free.
export const STEAM_CALLBACK_INTERVAL_MS = 50;

// Binds a ticket to our lobby server, which passes the same string to AuthenticateUserTicket. The server
// publishes it as tachyon_steam_ticket_identity; this is for servers from before that, and for the dev check.
export const DEFAULT_STEAM_TICKET_IDENTITY = "teiserver";

type SteamState = { available: false; reason: SteamUnavailableReason } | { available: true; steam: Steamworks; appId: number; steamId: string; personaName: string; callbacks: NodeJS.Timeout };

let state: SteamState = { available: false, reason: "not_steam_edition" };

// The wrapper writes to the console, which never reaches the log file a player sends us.
function routeLibraryLogging({ SteamLogger }: SteamworksModule) {
    SteamLogger.setLogger({
        debug: (...args) => libraryLog.debug(format(...args)),
        info: (...args) => libraryLog.info(format(...args)),
        warn: (...args) => libraryLog.warn(format(...args)),
        error: (...args) => libraryLog.error(format(...args)),
    });
    // Debug output is kept or dropped by our log level, not the wrapper's switch.
    SteamLogger.setDebug(true);
}

function unavailable(reason: SteamUnavailableReason, message: string, err?: unknown) {
    log.warn(err === undefined ? message : `${message}: ${err instanceof Error ? err.message : String(err)}`);
    state = { available: false, reason };
}

// Steam syncs the folder whether or not its API works here, so this doesn't wait for that. A development build
// keeps its state in the checkout, which is never synced.
function warnIfNotSynced() {
    const synced = getSteamCloudStatePath();
    if (app.isPackaged && path.relative(synced, STATE_PATH) !== "") {
        log.warn(`Steam Cloud syncs ${synced}, but this client keeps its files in ${STATE_PATH}, so saves and settings won't sync`);
    }
}

function readCloudStatus(steam: Steamworks): SteamCloudStatus {
    try {
        return { account: steam.cloud.isCloudEnabledForAccount(), app: steam.cloud.isCloudEnabledForApp() };
    } catch (err) {
        return { error: err instanceof Error ? err.message : String(err) };
    }
}

function logCloudStatus(cloud: SteamCloudStatus) {
    if ("error" in cloud) {
        log.warn(`Could not read whether Steam Cloud is on: ${cloud.error}`);
    } else {
        const onOff = (enabled: boolean) => (enabled ? "on" : "off");
        log.info(`Steam Cloud is ${onOff(cloud.account)} for the account and ${onOff(cloud.app)} for the game`);
    }
}

// Never fatal: without Steam the client runs as it would anywhere else.
function init() {
    if (!EDITION_FEATURES.steamApi) {
        return;
    }
    warnIfNotSynced();

    const appId = resolveSteamAppId({ env: process.env.SteamAppId, metadata: STEAM_APP_ID_FROM_METADATA });
    if (appId === undefined) {
        return unavailable("no_app_id", "No Steam App ID: SteamAppId is unset and the build names none; running without Steam");
    }

    let load: ReturnType<typeof loadSteamworks>;
    try {
        load = loadSteamworks();
    } catch (err) {
        return unavailable("init_failed", "Could not load steamworks-ffi-node; running without Steam", err);
    }
    if (load.status === "library_missing") {
        return unavailable("library_missing", `Steam library not found at ${load.libraryPath ?? `(none for ${process.platform})`}; running without Steam`);
    }

    routeLibraryLogging(load.module);
    log.info(`Initialising Steam for App ID ${appId} with SDK ${STEAMWORKS_SDK_VERSION ?? "(unknown)"} library ${load.libraryPath}`);

    // Child processes, the engine included, inherit it. The wrapper sets it too, but only as an undocumented side effect.
    process.env.SteamAppId = String(appId);

    const { steam } = load;
    let steamId: string;
    let personaName: string;
    try {
        if (!steam.init({ appId })) {
            return unavailable("init_failed", "Steam did not initialise (is the Steam client running and logged in?); running without Steam");
        }
        steamId = steam.getStatus().steamId;
        personaName = steam.friends.getPersonaName();
    } catch (err) {
        steam.shutdown();
        return unavailable("init_failed", "Steam failed to initialise; running without Steam", err);
    }

    const callbacks = setInterval(() => steam.runCallbacks(), STEAM_CALLBACK_INTERVAL_MS);
    callbacks.unref();
    state = { available: true, steam, appId, steamId, personaName, callbacks };
    log.info("Steam initialised");
    logCloudStatus(readCloudStatus(steam));
}

function shutdown() {
    if (!state.available) {
        return;
    }

    clearInterval(state.callbacks);
    state.steam.shutdown();
    state = { available: false, reason: "shutdown" };
}

function getStatus(): SteamStatus {
    if (!state.available) {
        return { sdkVersion: STEAMWORKS_SDK_VERSION, available: false, reason: state.reason };
    }

    return { sdkVersion: STEAMWORKS_SDK_VERSION, available: true, appId: state.appId, steamId: state.steamId, personaName: state.personaName, cloud: readCloudStatus(state.steam) };
}

/**
 * A ticket for the lobby server to check with Steam's Web API. Cancel it once the server has checked it.
 */
async function getWebApiTicket(identity: string): Promise<{ hex: string; cancel: () => void }> {
    if (!state.available) {
        throw new Error(`Steam is unavailable: ${state.reason}`);
    }

    const { steam } = state;
    const result = await steam.user.getAuthTicketForWebApi({ genericString: identity });
    if (!result.success) {
        throw new Error(result.error ?? "Steam refused a Web API ticket");
    }

    return { hex: result.ticketHex, cancel: () => steam.user.cancelAuthTicket(result.authTicket) };
}

async function checkWebApiTicket(): Promise<SteamTicketCheck> {
    if (!settingsService.getSettings().devMode) {
        throw new Error("dev_mode_only");
    }

    const ticket = await getWebApiTicket(DEFAULT_STEAM_TICKET_IDENTITY);
    ticket.cancel();

    return { length: ticket.hex.length, prefix: ticket.hex.slice(0, 8) };
}

function registerIpcHandlers() {
    ipcMain.handle("steam:getStatus", () => getStatus());
    ipcMain.handle("steam:checkWebApiTicket", () => overIpc(checkWebApiTicket, () => "ticket_failed"));
}

export const steamService = {
    init,
    shutdown,
    getStatus,
    getWebApiTicket,
    registerIpcHandlers,
};
