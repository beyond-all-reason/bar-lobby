// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

/* eslint-disable @typescript-eslint/no-explicit-any */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

describe("Main Process Lifecycle", () => {
    let mockApp: any;
    let mockDialog: any;
    let mockProcess: any;
    let mockProtocol: any;
    let mockSession: any;
    let mockNet: any;

    // Mock all services
    const mockServices = {
        engineService: { registerIpcHandlers: vi.fn() },
        settingsService: {
            init: vi.fn().mockResolvedValue(undefined),
            registerIpcHandlers: vi.fn(),
            getSettings: vi.fn().mockReturnValue({ assetsPath: "", lobbyServerOverride: "", customServerList: [] }),
            updateSettings: vi.fn().mockResolvedValue(undefined),
        },
        legalService: { init: vi.fn().mockResolvedValue(undefined), registerIpcHandlers: vi.fn() },
        customLobbiesService: {
            init: vi.fn().mockResolvedValue(undefined),
            registerIpcHandlers: vi.fn(),
        },
        configService: {
            init: vi.fn().mockResolvedValue(undefined),
            registerIpcHandlers: vi.fn(),
            getConfig: vi.fn().mockReturnValue({ configUrl: "", defaultServers: ["wss://server4.beyondallreason.info"] }),
        },
        accountService: { init: vi.fn().mockResolvedValue(undefined) },
        replaysService: { init: vi.fn().mockResolvedValue(undefined), registerIpcHandlers: vi.fn() },
        gameService: { registerIpcHandlers: vi.fn() },
        mapsService: { registerIpcHandlers: vi.fn() },
        autoUpdaterService: { init: vi.fn().mockResolvedValue(undefined), registerIpcHandlers: vi.fn() },
        contentService: { registerIpcHandlers: vi.fn() },
        contentAPI: { init: vi.fn().mockResolvedValue(undefined), reinit: vi.fn().mockResolvedValue(undefined) },
        logService: { registerIpcHandlers: vi.fn() },
        infoService: { registerIpcHandlers: vi.fn() },
        authService: { init: vi.fn().mockResolvedValue(undefined), registerIpcHandlers: vi.fn() },
        accountLinkService: { registerIpcHandlers: vi.fn() },
        tachyonService: { registerIpcHandlers: vi.fn() },
        shellService: { registerIpcHandlers: vi.fn() },
        miscService: { registerIpcHandlers: vi.fn() },
        navigationService: { registerIpcHandlers: vi.fn() },
        pathsService: { registerIpcHandlers: vi.fn() },
        engineSettingsService: { registerIpcHandlers: vi.fn() },
        steamService: { init: vi.fn(), shutdown: vi.fn(), registerIpcHandlers: vi.fn(), getStatus: vi.fn().mockReturnValue({ available: false, reason: "not_steam_edition" }) },
        teamGameService: { registerIpcHandlers: vi.fn() },
    };
    const mockRelaunchedThroughSteam = vi.fn().mockReturnValue(false);
    const mockSetAssetsPath = vi.fn();
    const mockInitProfile = vi.fn().mockResolvedValue("local");
    const mockWarn = vi.fn();

    beforeEach(async () => {
        vi.clearAllMocks();
        vi.resetModules();
        mockServices.settingsService.getSettings.mockReturnValue({ assetsPath: "", lobbyServerOverride: "", customServerList: [] });

        vi.stubGlobal("SPLASH_WINDOW_VITE_DEV_SERVER_URL", "http://localhost:5173/splash.html");
        vi.stubGlobal("MAIN_WINDOW_VITE_DEV_SERVER_URL", "http://localhost:5173/index.html");

        mockApp = {
            requestSingleInstanceLock: vi.fn().mockReturnValue(true),
            exit: vi.fn(),
            quit: vi.fn(),
            whenReady: vi.fn().mockResolvedValue(undefined),
            on: vi.fn(),
            setName: vi.fn(),
            enableSandbox: vi.fn(),
            commandLine: {
                appendSwitch: vi.fn(),
            },
        };

        mockProtocol = {
            registerSchemesAsPrivileged: vi.fn(),
            handle: vi.fn(),
        };

        mockSession = {
            defaultSession: {
                webRequest: {
                    onHeadersReceived: vi.fn(),
                },
            },
        };

        mockNet = {
            fetch: vi.fn(),
        };

        mockDialog = {
            showMessageBoxSync: vi.fn().mockReturnValue(1),
        };

        mockProcess = {
            env: { NODE_ENV: "development" },
            platform: "linux",
            on: vi.fn(),
            listeners: vi.fn().mockResolvedValue([]),
        };

        vi.doMock("electron", () => ({
            app: mockApp,
            dialog: mockDialog,
            protocol: mockProtocol,
            session: mockSession,
            net: mockNet,

            BrowserWindow: vi.fn().mockImplementation(() => ({
                loadURL: vi.fn(),
                show: vi.fn(),
                on: vi.fn(),
                destroy: vi.fn(),
                webContents: {
                    on: vi.fn(),
                    send: vi.fn(),
                },
            })),
            nativeImage: {
                createEmpty: vi.fn().mockReturnValue({}),
                createFromPath: vi.fn().mockReturnValue({}),
                createFromBuffer: vi.fn().mockReturnValue({}),
                createFromDataURL: vi.fn().mockReturnValue({}),
            },
        }));

        vi.doMock("node:net", () => ({
            default: {
                setDefaultAutoSelectFamily: vi.fn(),
            },
        }));

        vi.doMock("@main/splash-window", () => ({
            createSplashWindow: vi.fn().mockReturnValue({
                webContents: {},
                once: vi.fn(),
                destroy: vi.fn(),
                close: vi.fn(),
            }),
        }));

        vi.doMock("@main/browser-behaviours", () => ({
            installApplicationMenu: vi.fn(),
        }));

        vi.doMock("@main/main-window", () => ({
            createWindow: vi.fn().mockReturnValue({
                webContents: {},
                on: vi.fn(),
            }),
            windowIcon: vi.fn(),
        }));

        vi.doMock("@main/desktop-integration", () => ({
            installAppImageDesktopEntry: vi.fn(),
        }));

        vi.doMock("@main/typed-ipc", () => ({
            typedWebContents: vi.fn().mockReturnValue({}),
            ipcMain: {
                handle: vi.fn(),
            },
        }));

        vi.doMock("@main/utils/logger", () => ({
            logger: vi.fn().mockReturnValue({
                info: vi.fn(),
                warn: mockWarn,
                error: vi.fn(),
            }),
        }));

        vi.doMock("@main/config/app", () => ({
            APP_NAME: "Test App",
            SCENARIO_IMAGE_PATH: "/test/path",
            LEGACY_SAVES_PATH: "/test/saves/singleplayer",
            LOCAL_PROFILE_ID: "local",
            getSavesPath: (id: string) => `/test/saves/${id}/singleplayer`,
            setAssetsPath: mockSetAssetsPath,
        }));
        vi.doMock("@main/content/singleplayer/saves", () => ({ moveLegacySaves: vi.fn().mockResolvedValue("nothing-to-move") }));
        vi.doMock("@main/config/profile", () => ({ initProfile: mockInitProfile }));
        vi.doMock("@main/game/engine-config/engine-config", () => ({ engineConfig: { init: vi.fn().mockResolvedValue(undefined) } }));

        // resetModules leaves the mock registry alone, so a test that mocks another edition would otherwise
        // leave every later test on it. doUnmock would drop the setup file's mock too and let BAR_EDITION in.
        const { editionFeatures } = await vi.importActual<typeof import("@shared/edition")>("@shared/edition");
        vi.doMock("@main/config/edition", () => ({ EDITION: "standalone", EDITION_FEATURES: editionFeatures("standalone") }));

        // Mock all services
        vi.doMock("@main/services/replays.service", () => ({ default: mockServices.replaysService }));
        vi.doMock("@main/services/game.service", () => ({ default: mockServices.gameService }));
        vi.doMock("@main/services/maps.service", () => ({ default: mockServices.mapsService }));
        vi.doMock("@main/services/engine.service", () => ({ default: mockServices.engineService }));
        vi.doMock("@main/services/auto-updater.service", () => ({ default: mockServices.autoUpdaterService }));
        vi.doMock("@main/services/config.service", () => ({ configService: mockServices.configService }));
        vi.doMock("@main/services/content.service", () => ({ default: mockServices.contentService }));
        vi.doMock("@main/content/content-api", () => ({ contentAPI: mockServices.contentAPI }));
        vi.doMock("@main/game/game", () => ({ gameAPI: {} }));
        vi.doMock("@main/services/settings.service", () => ({ settingsService: mockServices.settingsService }));
        vi.doMock("@main/services/legal.service", () => ({ legalService: mockServices.legalService }));
        vi.doMock("@main/services/custom-lobbies.service", () => ({ customLobbiesService: mockServices.customLobbiesService }));
        vi.doMock("@main/services/info.service", () => ({ infoService: mockServices.infoService }));
        vi.doMock("@main/services/log.service", () => ({ logService: mockServices.logService }));
        vi.doMock("@main/services/auth.service", () => ({ authService: mockServices.authService }));
        vi.doMock("@main/services/account-link.service", () => ({ accountLinkService: mockServices.accountLinkService }));
        vi.doMock("@main/services/tachyon.service", () => ({ tachyonService: mockServices.tachyonService }));
        vi.doMock("@main/services/shell.service", () => ({ shellService: mockServices.shellService }));
        vi.doMock("@main/services/news.service", () => ({ miscService: mockServices.miscService }));
        vi.doMock("@main/services/navigation.service", () => ({ navigationService: mockServices.navigationService }));
        vi.doMock("@main/services/paths.service", () => ({ pathsService: mockServices.pathsService }));
        vi.doMock("@main/services/engine-settings.service", () => ({ engineSettingsService: mockServices.engineSettingsService }));
        vi.doMock("@main/services/steam.service", () => ({ steamService: mockServices.steamService }));
        vi.doMock("@main/services/team-game.service", () => ({ teamGameService: mockServices.teamGameService }));
        mockRelaunchedThroughSteam.mockReturnValue(false);
        vi.doMock("@main/steam/steam-restart", () => ({ relaunchedThroughSteam: mockRelaunchedThroughSteam }));

        vi.stubGlobal("process", mockProcess);
    });

    afterEach(() => {
        vi.clearAllMocks();
        vi.resetModules();
    });

    it("should exit if single instance lock is not acquired in production", async () => {
        mockApp.requestSingleInstanceLock.mockReturnValue(false);
        mockProcess.env.NODE_ENV = "production";

        await import("@main/main");

        expect(mockApp.requestSingleInstanceLock).toHaveBeenCalled();
        expect(mockApp.exit).toHaveBeenCalledWith(0);
    });

    // Steam starts another copy, which must find the lock free.
    it("should exit without taking the lock when relaunching through Steam", async () => {
        mockRelaunchedThroughSteam.mockReturnValue(true);

        await import("@main/main");

        expect(mockApp.exit).toHaveBeenCalledWith(0);
        expect(mockApp.requestSingleInstanceLock).not.toHaveBeenCalled();
    });

    it("should shut Steam down when the app quits", async () => {
        await import("@main/main");

        const willQuit = mockApp.on.mock.calls.find(([event]: [string]) => event === "will-quit")?.[1];
        expect(willQuit).toBeDefined();
        willQuit();
        expect(mockServices.steamService.shutdown).toHaveBeenCalled();
    });

    it("should start the app successfully and initialize basic configurations", async () => {
        await import("@main/main");

        expect(mockApp.requestSingleInstanceLock).toHaveBeenCalled();
        expect(mockApp.setName).toHaveBeenCalledWith("Test App");
        expect(mockApp.on).toHaveBeenCalledWith("window-all-closed", expect.any(Function));
        expect(mockApp.enableSandbox).toHaveBeenCalled();
        expect(mockApp.commandLine.appendSwitch).toHaveBeenCalledWith("disable-features", "HardwareMediaKeyHandling,MediaSessionService");
        expect(mockApp.commandLine.appendSwitch).toHaveBeenCalledWith("disable-pinch", "1");
        expect(mockApp.whenReady).toHaveBeenCalled();
    });

    it("should handle graceful exit on SIGTERM for non-Windows platforms", async () => {
        mockProcess.platform = "linux";
        let sigTermHandler: any;
        mockProcess.on.mockImplementation((event: string, handler: any) => {
            if (event === "SIGTERM") {
                sigTermHandler = handler;
            }
        });

        await import("@main/main");

        expect(mockProcess.on).toHaveBeenCalledWith("SIGTERM", expect.any(Function));

        // Simulate SIGTERM
        sigTermHandler();
        expect(mockApp.quit).toHaveBeenCalled();
    });

    it("should handle graceful exit on message for Windows platform", async () => {
        mockProcess.platform = "win32";
        let messageHandler: any;
        mockProcess.on.mockImplementation((event: string, handler: any) => {
            if (event === "message") {
                messageHandler = handler;
            }
        });

        await import("@main/main");

        expect(mockProcess.on).toHaveBeenCalledWith("message", expect.any(Function));

        // Simulate graceful-exit message
        messageHandler("graceful-exit");
        expect(mockApp.quit).toHaveBeenCalled();
    });

    it("should not handle graceful exit in production environment", async () => {
        mockProcess.env.NODE_ENV = "production";

        await import("@main/main");

        expect(mockProcess.on).not.toHaveBeenCalled();
    });

    it("should initialize services when app is ready", async () => {
        await import("@main/main");

        expect(mockDialog.showMessageBoxSync).not.toHaveBeenCalled();
        expect(mockServices.configService.init).toHaveBeenCalled();
        expect(mockServices.settingsService.init).toHaveBeenCalled();
        expect(mockServices.customLobbiesService.init).toHaveBeenCalled();
        expect(mockServices.contentAPI.init).toHaveBeenCalled();
        expect(mockServices.authService.init).toHaveBeenCalled();
        expect(mockServices.replaysService.init).toHaveBeenCalled();
        expect(mockServices.autoUpdaterService.init).toHaveBeenCalled();
        expect(mockServices.steamService.init).toHaveBeenCalled();
    });

    it("fixes the profile from the Steam account after Steam and before any profile's settings", async () => {
        mockServices.steamService.getStatus.mockReturnValueOnce({ available: true, steamId: "76561198000000001" });

        await import("@main/main");
        await vi.waitFor(() => expect(mockServices.settingsService.init).toHaveBeenCalled());

        expect(mockInitProfile).toHaveBeenCalledWith({ steamEdition: false, steamId: "76561198000000001" });
        const order = (mock: { mock: { invocationCallOrder: number[] } }) => mock.mock.invocationCallOrder[0];
        expect(order(mockServices.steamService.init)).toBeLessThan(order(mockInitProfile));
        expect(order(mockInitProfile)).toBeLessThan(order(mockServices.settingsService.init));
        expect(order(mockInitProfile)).toBeLessThan(order(mockServices.customLobbiesService.init));
    });

    // A saved assets path on a drive that is not there makes content init throw, and the screen that lets
    // the user repoint it cannot appear unless the window is created anyway.
    it("should still create the window when content initialisation fails", async () => {
        mockServices.contentAPI.init.mockRejectedValueOnce(new Error("ENOENT: assets path is gone"));

        await import("@main/main");
        await vi.waitFor(() => expect(mockServices.pathsService.registerIpcHandlers).toHaveBeenCalled());

        expect(mockServices.contentAPI.init).toHaveBeenCalled();
        expect(mockServices.contentService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.pathsService.registerIpcHandlers).toHaveBeenCalled();
    });

    it("should apply a saved assets path on the standalone edition", async () => {
        mockServices.settingsService.getSettings.mockReturnValue({ assetsPath: "/saved/assets", lobbyServerOverride: "", customServerList: [] });

        await import("@main/main");

        expect(mockSetAssetsPath).toHaveBeenCalledWith("/saved/assets");
    });

    // The state directory is shared with the standalone client, so the saved path may be one it chose.
    it("should ignore a saved assets path on an edition with a fixed assets directory", async () => {
        const { editionFeatures } = await vi.importActual<typeof import("@shared/edition")>("@shared/edition");
        vi.doMock("@main/config/edition", () => ({ EDITION: "steam", EDITION_FEATURES: editionFeatures("steam") }));
        mockServices.settingsService.getSettings.mockReturnValue({ assetsPath: "/saved/assets", lobbyServerOverride: "", customServerList: [] });

        await import("@main/main");

        expect(mockServices.contentAPI.init).toHaveBeenCalled();
        expect(mockSetAssetsPath).not.toHaveBeenCalled();
    });

    it("should register IPC handlers when app is ready", async () => {
        await import("@main/main");
        // Startup runs on after the import resolves, and registering handlers is the last of it.
        await vi.waitFor(() => expect(mockServices.pathsService.registerIpcHandlers).toHaveBeenCalled());

        expect(mockServices.configService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.logService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.infoService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.settingsService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.customLobbiesService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.authService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.accountLinkService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.tachyonService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.replaysService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.contentService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.engineService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.gameService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.mapsService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.shellService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.miscService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.autoUpdaterService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.navigationService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.engineSettingsService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.steamService.registerIpcHandlers).toHaveBeenCalled();
        expect(mockServices.teamGameService.registerIpcHandlers).toHaveBeenCalled();
    });

    it("should warn and continue when the user chooses to continue on an unsupported platform", async () => {
        mockProcess.platform = "darwin";
        mockDialog.showMessageBoxSync.mockReturnValue(1);

        await import("@main/main");

        expect(mockWarn).toHaveBeenCalledWith("Client is running on unsupported platform: macOS");
        expect(mockWarn).toHaveBeenCalledWith("Continuing on unsupported platform at user request");
        expect(mockDialog.showMessageBoxSync).toHaveBeenCalledOnce();
        expect(mockApp.exit).not.toHaveBeenCalled();
        expect(mockServices.configService.init).toHaveBeenCalled();
    });

    it("should warn and exit when the user chooses to quit on an unsupported platform", async () => {
        mockProcess.platform = "darwin";
        mockDialog.showMessageBoxSync.mockReturnValue(0);

        await import("@main/main");

        expect(mockWarn).toHaveBeenCalledWith("Client is running on unsupported platform: macOS");
        expect(mockDialog.showMessageBoxSync).toHaveBeenCalledOnce();
        expect(mockApp.exit).toHaveBeenCalledWith(1);
        expect(mockServices.configService.init).not.toHaveBeenCalled();
    });
});
