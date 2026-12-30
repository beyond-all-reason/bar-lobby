// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
    const steam = {
        init: vi.fn(),
        shutdown: vi.fn(),
        runCallbacks: vi.fn(),
        getStatus: vi.fn(() => ({ initialized: true, appId: 480, steamId: "76561197960287930" })),
        friends: { getPersonaName: vi.fn(() => "Commander") },
        user: { getAuthTicketForWebApi: vi.fn(), cancelAuthTicket: vi.fn() },
        cloud: { isCloudEnabledForAccount: vi.fn(() => true), isCloudEnabledForApp: vi.fn(() => true) },
    };
    const SteamLogger = { setLogger: vi.fn(), setDebug: vi.fn() };

    return {
        steam,
        SteamLogger,
        loadSteamworks: vi.fn(),
        handlers: new Map<string, (...args: unknown[]) => unknown>(),
        log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
        devMode: true,
        isPackaged: false,
        statePath: "",
    };
});

const SYNCED_PATH = path.resolve("/roaming/BeyondAllReason");

vi.mock("electron", () => ({
    app: {
        get isPackaged() {
            return mocks.isPackaged;
        },
    },
}));
vi.mock("@main/config/app", () => ({
    get STATE_PATH() {
        return mocks.statePath;
    },
    getSteamCloudStatePath: () => SYNCED_PATH,
}));
vi.mock("@main/steam/steam-loader", () => ({ loadSteamworks: mocks.loadSteamworks }));
vi.mock("@main/utils/logger", () => ({ logger: () => mocks.log }));
vi.mock("@main/services/settings.service", () => ({ settingsService: { getSettings: () => ({ devMode: mocks.devMode }) } }));
vi.mock("@main/typed-ipc", () => ({ ipcMain: { handle: (channel: string, fn: (...args: unknown[]) => unknown) => mocks.handlers.set(channel, fn) } }));

async function importWith(edition: "steam" | "standalone", metadataAppId?: number) {
    const { editionFeatures } = await vi.importActual<typeof import("@shared/edition")>("@shared/edition");
    vi.doMock("@main/config/edition", () => ({ EDITION_FEATURES: editionFeatures(edition), STEAM_APP_ID_FROM_METADATA: metadataAppId, STEAMWORKS_SDK_VERSION: "1.64" }));

    return import("@main/services/steam.service");
}

describe("steamService", () => {
    beforeEach(() => {
        vi.resetModules();
        vi.useFakeTimers();
        vi.stubEnv("SteamAppId", "480");
        mocks.devMode = true;
        mocks.isPackaged = false;
        mocks.statePath = SYNCED_PATH;
        mocks.handlers.clear();
        mocks.loadSteamworks.mockReturnValue({ status: "loaded", module: { SteamLogger: mocks.SteamLogger }, steam: mocks.steam, libraryPath: "/sdk/steam_api64.dll" });
        mocks.steam.init.mockReturnValue(true);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllEnvs();
        vi.clearAllMocks();
    });

    it("never loads the library on the standalone edition", async () => {
        const { steamService } = await importWith("standalone");
        steamService.init();

        expect(mocks.loadSteamworks).not.toHaveBeenCalled();
        expect(steamService.getStatus()).toEqual({ sdkVersion: "1.64", available: false, reason: "not_steam_edition" });
    });

    it("warns once and runs without Steam when the library is missing", async () => {
        mocks.loadSteamworks.mockReturnValue({ status: "library_missing", libraryPath: "/sdk/steam_api64.dll" });
        const { steamService } = await importWith("steam");
        steamService.init();

        expect(mocks.log.warn).toHaveBeenCalledOnce();
        expect(mocks.log.warn.mock.calls[0][0]).toContain("/sdk/steam_api64.dll");
        expect(steamService.getStatus()).toMatchObject({ available: false, reason: "library_missing" });
    });

    it("runs without Steam when there is no App ID", async () => {
        vi.stubEnv("SteamAppId", "");
        const { steamService } = await importWith("steam");
        steamService.init();

        expect(mocks.loadSteamworks).not.toHaveBeenCalled();
        expect(steamService.getStatus()).toMatchObject({ available: false, reason: "no_app_id" });
    });

    it("uses the packaged App ID when Steam did not set one", async () => {
        vi.stubEnv("SteamAppId", "");
        const { steamService } = await importWith("steam", 1000);
        steamService.init();

        expect(mocks.steam.init).toHaveBeenCalledWith({ appId: 1000 });
    });

    it("passes the App ID on to child processes", async () => {
        vi.stubEnv("SteamAppId", "");
        const { steamService } = await importWith("steam", 1000);
        steamService.init();

        expect(process.env.SteamAppId).toBe("1000");
    });

    it("runs without Steam, and shuts it down, when reading the user fails after initialising", async () => {
        mocks.steam.friends.getPersonaName.mockImplementationOnce(() => {
            throw new Error("no friends interface");
        });
        const { steamService, STEAM_CALLBACK_INTERVAL_MS } = await importWith("steam");
        steamService.init();
        vi.advanceTimersByTime(STEAM_CALLBACK_INTERVAL_MS * 3);

        expect(steamService.getStatus()).toMatchObject({ available: false, reason: "init_failed" });
        expect(mocks.steam.shutdown).toHaveBeenCalledOnce();
        expect(mocks.steam.runCallbacks).not.toHaveBeenCalled();
    });

    it("runs without Steam when Steam does not initialise", async () => {
        mocks.steam.init.mockReturnValue(false);
        const { steamService } = await importWith("steam");
        steamService.init();

        expect(mocks.log.warn).toHaveBeenCalledOnce();
        expect(steamService.getStatus()).toMatchObject({ available: false, reason: "init_failed" });
        vi.advanceTimersByTime(1000);
        expect(mocks.steam.runCallbacks).not.toHaveBeenCalled();
    });

    it("runs without Steam when loading the library throws", async () => {
        mocks.loadSteamworks.mockImplementation(() => {
            throw new Error("Cannot find the native Koffi module");
        });
        const { steamService } = await importWith("steam");
        steamService.init();

        expect(steamService.getStatus()).toMatchObject({ available: false, reason: "init_failed" });
    });

    it("reports the Steam user and pumps callbacks once initialised", async () => {
        const { steamService, STEAM_CALLBACK_INTERVAL_MS } = await importWith("steam");
        steamService.init();

        expect(mocks.steam.init).toHaveBeenCalledWith({ appId: 480 });
        expect(steamService.getStatus()).toEqual({ sdkVersion: "1.64", available: true, appId: 480, steamId: "76561197960287930", personaName: "Commander", cloud: { account: true, app: true } });
        vi.advanceTimersByTime(STEAM_CALLBACK_INTERVAL_MS * 3);
        expect(mocks.steam.runCallbacks).toHaveBeenCalledTimes(3);
    });

    it("stops pumping callbacks and shuts Steam down on quit", async () => {
        const { steamService, STEAM_CALLBACK_INTERVAL_MS } = await importWith("steam");
        steamService.init();
        steamService.shutdown();
        vi.advanceTimersByTime(STEAM_CALLBACK_INTERVAL_MS * 3);

        expect(mocks.steam.shutdown).toHaveBeenCalledOnce();
        expect(mocks.steam.runCallbacks).not.toHaveBeenCalled();
        expect(steamService.getStatus()).toMatchObject({ available: false, reason: "shutdown" });
    });

    it("sends the library's logging to our log", async () => {
        const { steamService } = await importWith("steam");
        steamService.init();
        const [sink] = mocks.SteamLogger.setLogger.mock.calls[0];
        sink.warn("[Steamworks] something %s", "odd");

        expect(mocks.log.warn).toHaveBeenCalledWith("[Steamworks] something odd");
        expect(mocks.SteamLogger.setDebug).toHaveBeenCalledWith(true);
    });

    describe("Steam Cloud", () => {
        const warnings = () => mocks.log.warn.mock.calls.map(([text]) => text);

        it("reports and logs whether it is on, and reports a later change", async () => {
            mocks.steam.cloud.isCloudEnabledForApp.mockReturnValueOnce(false);
            const { steamService } = await importWith("steam");
            steamService.init();

            expect(mocks.log.info).toHaveBeenCalledWith("Steam Cloud is on for the account and off for the game");
            expect(steamService.getStatus()).toMatchObject({ cloud: { account: true, app: true } });
        });

        it("still starts Steam when it can't be read", async () => {
            mocks.steam.cloud.isCloudEnabledForAccount.mockImplementation(() => {
                throw new Error("no remote storage interface");
            });
            const { steamService } = await importWith("steam");
            steamService.init();

            expect(steamService.getStatus()).toMatchObject({ available: true, cloud: { error: "no remote storage interface" } });
            expect(warnings()).toEqual([expect.stringContaining("no remote storage interface")]);
            mocks.steam.cloud.isCloudEnabledForAccount.mockImplementation(() => true);
        });

        it("warns when a packaged client keeps its files where Steam doesn't sync", async () => {
            mocks.isPackaged = true;
            mocks.statePath = path.resolve("/elsewhere/BeyondAllReason");
            (await importWith("steam")).steamService.init();

            expect(warnings()).toEqual([expect.stringContaining(mocks.statePath)]);
        });

        it.each([
            ["a packaged client in the synced place", "steam", true, SYNCED_PATH],
            ["a development build", "steam", false, path.resolve("/checkout/state")],
            ["the standalone edition", "standalone", true, path.resolve("/elsewhere")],
        ] as const)("doesn't warn about the place for %s", async (_case, edition, isPackaged, statePath) => {
            mocks.isPackaged = isPackaged;
            mocks.statePath = statePath;
            (await importWith(edition)).steamService.init();

            expect(warnings()).toEqual([]);
        });
    });

    describe("the Web API ticket check", () => {
        it("reports only the ticket's length and start, and cancels it", async () => {
            mocks.steam.user.getAuthTicketForWebApi.mockResolvedValue({ success: true, ticketHex: "ABCDEF0123456789", authTicket: 7 });
            const { steamService } = await importWith("steam");
            steamService.init();
            steamService.registerIpcHandlers();

            const result = await mocks.handlers.get("steam:checkWebApiTicket")!();

            expect(result).toEqual({ status: "success", data: { length: 16, prefix: "ABCDEF01" } });
            expect(mocks.steam.user.cancelAuthTicket).toHaveBeenCalledWith(7);
        });

        it("fails when Steam is unavailable", async () => {
            const { steamService } = await importWith("standalone");
            steamService.registerIpcHandlers();

            expect(await mocks.handlers.get("steam:checkWebApiTicket")!()).toMatchObject({ status: "failed", reason: "ticket_failed" });
        });

        it("fails when Steam refuses the ticket", async () => {
            mocks.steam.user.getAuthTicketForWebApi.mockResolvedValue({ success: false, error: "Timeout waiting for Web API ticket callback" });
            const { steamService } = await importWith("steam");
            steamService.init();
            steamService.registerIpcHandlers();

            expect(await mocks.handlers.get("steam:checkWebApiTicket")!()).toMatchObject({ status: "failed", details: "Timeout waiting for Web API ticket callback" });
        });

        it("is refused outside dev mode", async () => {
            mocks.devMode = false;
            const { steamService } = await importWith("steam");
            steamService.init();
            steamService.registerIpcHandlers();

            expect(await mocks.handlers.get("steam:checkWebApiTicket")!()).toMatchObject({ status: "failed", details: "dev_mode_only" });
            expect(mocks.steam.user.getAuthTicketForWebApi).not.toHaveBeenCalled();
        });
    });
});
