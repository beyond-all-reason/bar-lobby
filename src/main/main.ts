// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import "@main/single-instance";

import { app, dialog, net, protocol, session } from "electron";
import path from "path";
import url from "url";
import netFromNode from "node:net";

import { createWindow, windowIcon } from "@main/main-window";
import { installAppImageDesktopEntry } from "@main/desktop-integration";
import { installApplicationMenu } from "@main/browser-behaviours";
import { settingsService } from "./services/settings.service";
import { legalService } from "./services/legal.service";
import { customLobbiesService } from "./services/custom-lobbies.service";
import { infoService } from "./services/info.service";
import { logService } from "@main/services/log.service";
import contentService from "./services/content.service";
import { contentAPI } from "@main/content/content-api";
import engineService from "./services/engine.service";
import mapsService from "./services/maps.service";
import gameService from "./services/game.service";
import { logger } from "./utils/logger";
import { APP_NAME, LEGACY_SAVES_PATH, LOCAL_PROFILE_ID, SCENARIO_IMAGE_PATH, getContentRoots, getSavesPath, setAssetsPath } from "./config/app";
import { initProfile } from "./config/profile";
import { moveLegacySaves } from "@main/content/singleplayer/saves";
import { engineConfig } from "@main/game/engine-config/engine-config";
import { shellService } from "@main/services/shell.service";
import replaysService from "@main/services/replays.service";
import { miscService } from "@main/services/news.service";
import autoUpdaterService from "@main/services/auto-updater.service";
import { authService } from "@main/services/auth.service";
import { accountLinkService } from "@main/services/account-link.service";
import { tachyonService } from "@main/services/tachyon.service";
import { typedWebContents } from "@main/typed-ipc";
import { navigationService } from "@main/services/navigation.service";
import { pathsService } from "./services/paths.service";
import { singleplayerService } from "@main/services/singleplayer.service";
import { engineSettingsService } from "@main/services/engine-settings.service";
import { steamService } from "@main/services/steam.service";
import { teamGameService } from "@main/services/team-game.service";
import { configService } from "./services/config.service";
import { EDITION_FEATURES } from "@main/config/edition";
import { reconcileCustomServers } from "@shared/lobby-server";
import { getBrandingPath } from "@main/config/branding";

// Enable happy eyeballs for IPv6/IPv4 dual stack.
netFromNode.setDefaultAutoSelectFamily(true);

const isUnsupportedPlatform = process.platform !== "win32" && process.platform !== "linux";

const log = logger("main/index.ts");
log.info("Starting Electron main process");
log.info("App instance lock acquired successfully.");
if (isUnsupportedPlatform) {
    log.warn(`Client is running on unsupported platform: ${process.platform === "darwin" ? "macOS" : process.platform}`);
}

if (process.env.NODE_ENV !== "production") {
    if (process.platform === "win32") {
        process.on("message", (data) => {
            if (data === "graceful-exit") {
                app.quit();
            }
        });
    } else {
        process.on("SIGTERM", () => {
            app.quit();
        });
    }
}

protocol.registerSchemesAsPrivileged([
    {
        scheme: "bar",
        privileges: {
            bypassCSP: true,
            // Lets <video> and <audio> stream and seek in the branding pack's intros.
            stream: true,
            // The planet scene reads the pack's planets with fetch(), and draws their textures with WebGL, which
            // refuses an image from another origin unless the response allows it.
            supportFetchAPI: true,
            corsEnabled: true,
        },
    },
]);

function registerBarFileProtocol() {
    protocol.handle("bar", async (request) => {
        try {
            const decodedUrl = decodeURIComponent(request.url);
            const filePath = decodedUrl.slice("bar://".length);
            // A URL can have a relative path added to it (the planet scene does), so a step up is refused outright.
            if (filePath.split(/[\\/]/).includes("..")) {
                log.error(`Attempt to access a file through "..": ${filePath}`);
                return new Response();
            }
            // Security Check: Ensure the file is within the content folder
            const resolvedFilePath = path.resolve(filePath);
            const whitelistedPaths = [SCENARIO_IMAGE_PATH, getBrandingPath(), ...getContentRoots().map((root) => root.path)];
            if (!whitelistedPaths.some((p) => resolvedFilePath.startsWith(p + path.sep))) {
                log.error(`Attempt to access file outside whitelisted paths: ${resolvedFilePath}`);
                return new Response();
            }
            const file = await net.fetch(url.pathToFileURL(resolvedFilePath).toString());
            // Readable by the app's own pages whatever their origin, so fetch() and WebGL can use it.
            const headers = new Headers(file.headers);
            headers.set("Access-Control-Allow-Origin", "*");
            return new Response(file.body, { status: file.status, statusText: file.statusText, headers });
        } catch (err) {
            log.error(err);
            return new Response();
        }
    });
}

app.setName(APP_NAME);
app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => steamService.shutdown());

// Security
app.enableSandbox();

// Command line switches
app.commandLine.appendSwitch("disable-features", "HardwareMediaKeyHandling,MediaSessionService");
app.commandLine.appendSwitch("disable-pinch", "1");

app.whenReady().then(async () => {
    if (isUnsupportedPlatform) {
        const choice = dialog.showMessageBoxSync({
            type: "warning",
            title: "Unsupported platform",
            message: "Beyond All Reason is only supported on Windows and Linux.",
            detail: "Continuing will use Linux paths and binaries; downloads and launching games will likely fail.",
            buttons: ["Quit", "Continue"],
            defaultId: 0,
            cancelId: 0,
            noLink: true,
        });
        if (choice === 0) {
            log.info("Quitting on unsupported platform at user request");
            app.exit(1);
            return;
        }
        log.warn("Continuing on unsupported platform at user request");
    }
    installApplicationMenu();
    registerBarFileProtocol();
    if (process.env.NODE_ENV !== "production") {
        try {
            // await installExtension(VUEJS_DEVTOOLS);
        } catch (err) {
            log.error("Vue Devtools failed to install:", err?.toString());
        }
    }
    // Define CSP for all webContents
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        const csp = {
            "default-src": ["'self'"],
            "style-src": ["'self'", "'unsafe-inline'"],
            "img-src": ["'self'", "blob:", "data:"],
            "media-src": ["'self'", "data:"],
        };
        // Those additional rules are needed when vue dev tools are injected.
        if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
            csp["img-src"].push("https://vue-i18n.intlify.dev/");
            csp["script-src"] = ["'self'", "'unsafe-inline'"];
            csp["font-src"] = ["'self'", "https://fonts.gstatic.com/"];
        }
        const cspHeader = Object.entries(csp)
            .map(([k, v]) => [k, ...v].join(" "))
            .join("; ");
        callback({
            responseHeaders: {
                ...details.responseHeaders,
                "Content-Security-Policy": [cspHeader],
            },
        });
    });
    // Initialize services
    // Config is fetched first because it contains URLs and other values that other services may depend on.
    await configService.init();
    // Before the profile, which is the Steam account's when there is one.
    steamService.init();
    // Into the local profile, before a first Steam profile copies it.
    const localSaves = getSavesPath(LOCAL_PROFILE_ID);
    const savesMove = await moveLegacySaves(LEGACY_SAVES_PATH, localSaves);
    if (savesMove === "moved") {
        log.info(`Moved singleplayer saves from ${LEGACY_SAVES_PATH} to ${localSaves}`);
    } else if (savesMove === "both-present") {
        log.warn(`Singleplayer saves exist in both ${LEGACY_SAVES_PATH} and ${localSaves}; using ${localSaves} and leaving the other alone`);
    } else if (typeof savesMove === "object") {
        log.error(`Could not move singleplayer saves from ${LEGACY_SAVES_PATH} to ${localSaves}: ${savesMove.failed}`);
    }
    const steam = steamService.getStatus();
    await initProfile({ steamEdition: EDITION_FEATURES.steamApi, steamId: steam.available ? steam.steamId : undefined });
    await settingsService.init();
    await legalService.init();
    const { lobbyServerOverride, customServerList } = settingsService.getSettings();
    const reconciledServers = reconcileCustomServers(lobbyServerOverride, customServerList, configService.getConfig().defaultServers);
    if (reconciledServers.join("\n") !== customServerList.join("\n")) {
        await settingsService.updateSettings({ customServerList: reconciledServers });
    }
    await customLobbiesService.init();
    // The state directory is shared between editions, so the saved path may be one a standalone install
    // chose, which an edition with a fixed assets directory must not pick up.
    const savedAssetsPath = settingsService.getSettings().assetsPath;
    if (savedAssetsPath && !process.env.BAR_ASSETS_PATH && EDITION_FEATURES.changeAssetsPath) {
        setAssetsPath(savedAssetsPath);
    }
    // A saved assets path can point somewhere unavailable, and the screen that lets the user repoint it
    // cannot appear if this throws on the way to creating the window.
    try {
        await contentAPI.init();
    } catch (err) {
        log.error("Content initialisation failed, starting anyway so the assets path can be changed", err);
    }
    // After content, which lists the installed engines. Not awaited: launches and the settings view wait for it.
    void engineConfig.init();
    await Promise.all([authService.init(), replaysService.init(), autoUpdaterService.init()]);

    // Before the window maps, so the desktop can find its icon on native Wayland.
    installAppImageDesktopEntry(windowIcon());
    const mainWindow = createWindow();
    const webContents = typedWebContents(mainWindow.webContents);
    // Handlers may need the webContents to send events
    configService.registerIpcHandlers();
    logService.registerIpcHandlers();
    infoService.registerIpcHandlers();
    settingsService.registerIpcHandlers();
    legalService.registerIpcHandlers();
    customLobbiesService.registerIpcHandlers();
    authService.registerIpcHandlers(webContents);
    accountLinkService.registerIpcHandlers();
    tachyonService.registerIpcHandlers(webContents);
    replaysService.registerIpcHandlers(webContents);
    contentService.registerIpcHandlers(webContents);
    engineService.registerIpcHandlers();
    gameService.registerIpcHandlers(webContents);
    mapsService.registerIpcHandlers(webContents);
    shellService.registerIpcHandlers();
    miscService.registerIpcHandlers();
    autoUpdaterService.registerIpcHandlers();
    navigationService.registerIpcHandlers(webContents);
    pathsService.registerIpcHandlers(webContents);
    singleplayerService.registerIpcHandlers(webContents);
    engineSettingsService.registerIpcHandlers(webContents);
    steamService.registerIpcHandlers();
    teamGameService.registerIpcHandlers(webContents);
});
