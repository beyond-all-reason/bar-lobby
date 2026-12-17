// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/no-unsafe-function-type */

import { beforeEach, describe, it, vi, expect, afterEach } from "vitest";
import { preloadNamespaces } from "../../../eslint/layer-boundaries.mjs";

type MockIpcRenderer = {
    invoke: Function;
    on: Function;
    removeListener: Function;
};

describe("Preload API Context Bridge", () => {
    let mockWindow: any;
    let mockIpcRenderer: MockIpcRenderer;
    let mockExposeInMainWorld: any;

    beforeEach(() => {
        mockWindow = {};

        mockExposeInMainWorld = vi.fn((name, api) => {
            mockWindow[name] = api;
        });

        mockIpcRenderer = {
            invoke: vi.fn(),
            on: vi.fn(),
            removeListener: vi.fn(),
        };

        vi.doMock("electron", () => ({
            contextBridge: { exposeInMainWorld: mockExposeInMainWorld },
        }));

        vi.doMock("@main/typed-ipc", () => ({
            ipcRenderer: mockIpcRenderer,
        }));

        vi.doMock("@main/replays/replay", () => ({ Replay: {} }));
        vi.doMock("@main/services/settings.service", () => ({ Settings: {} }));
        vi.doMock("@main/content/engine/engine-version", () => ({ EngineVersion: {} }));
        vi.doMock("@main/content/game/game-version", () => ({ GameVersion: {} }));
        vi.doMock("@main/content/maps/map-data", () => ({ MapData: {}, MapDownloadData: {} }));
        vi.doMock("@main/content/downloads", () => ({ DownloadInfo: {} }));
        vi.doMock("@main/services/info.service", () => ({ Info: {} }));
        vi.doMock("@main/game/battle/battle-types", () => ({ BattleWithMetadata: {} }));
        vi.doMock("tachyon-protocol", () => ({
            GetCommandData: {},
            GetCommandIds: () => [],
            GetCommands: () => [],
        }));
        vi.doMock("@main/game/game", () => ({ MultiplayerLaunchSettings: {} }));
        vi.doMock("@main/services/log.service", () => ({ logLevels: {} }));
    });

    afterEach(() => {
        vi.clearAllMocks();
        vi.resetModules();
    });

    function listenersFor(channel: string) {
        return (mockIpcRenderer.on as ReturnType<typeof vi.fn>).mock.calls.filter(([name]) => name === channel).map(([, listener]) => listener);
    }

    it("should expose exactly the namespaces the layer boundary lint checks", async () => {
        await import("@preload/preload");

        expect(Object.keys(mockWindow).sort(), "preloadNamespaces in eslint/layer-boundaries.mjs").toEqual([...preloadNamespaces].sort());
    });

    it("should expose application logs API", async () => {
        await import("@preload/preload");

        mockWindow.log.purge();
        mockWindow.log.pack();
        mockWindow.log.upload();
        mockWindow.log.log("mock_filename", "debug", "mock message");

        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("log:purge");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("log:pack");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("log:upload");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("log:log", "mock_filename", "debug", "mock message");
    });

    it("should expose info API", async () => {
        await import("@preload/preload");

        mockWindow.info.getInfo();

        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("info:get");
    });

    it("should expose main window API", async () => {
        await import("@preload/preload");

        mockWindow.mainWindow.setFullscreen(true);
        mockWindow.mainWindow.setSize(1920, 1080);
        mockWindow.mainWindow.flashFrame(false);
        mockWindow.mainWindow.minimize();
        mockWindow.mainWindow.isFullscreen();
        mockWindow.mainWindow.setUiScale(1.25);

        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("mainWindow:setFullscreen", true);
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("mainWindow:setSize", 1920, 1080);
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("mainWindow:flashFrame", false);
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("mainWindow:minimize");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("mainWindow:isFullscreen");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("mainWindow:setUiScale", 1.25);
    });

    it("should expose shell API", async () => {
        await import("@preload/preload");

        mockWindow.shell.openStateDir();
        mockWindow.shell.openAssetsDir();
        mockWindow.shell.openSettingsFile();
        mockWindow.shell.openStartScript();
        mockWindow.shell.openReplaysDir();
        mockWindow.shell.showReplayInFolder("replay1");
        mockWindow.shell.openInBrowser("https://example.com");

        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("shell:openStateDir");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("shell:openAssetsDir");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("shell:openSettingsFile");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("shell:openStartScript");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("shell:openReplaysDir");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("shell:showReplayInFolder", "replay1");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("shell:openInBrowser", "https://example.com");
    });

    it("should expose replays API", async () => {
        await import("@preload/preload");

        mockWindow.replays.sync(["replay1", "replay2"]);
        mockWindow.replays.delete("replay1");

        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("replays:sync", ["replay1", "replay2"]);
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("replays:delete", "replay1");
    });

    it("should expose settings API", async () => {
        await import("@preload/preload");

        mockWindow.settings.getSettings();
        mockWindow.settings.updateSettings({ foo: "bar" });

        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("settings:get");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("settings:update", { foo: "bar" });
    });

    it("should expose custom lobbies API", async () => {
        await import("@preload/preload");

        mockWindow.customLobbies.get();
        mockWindow.customLobbies.update({ autoRefresh: true });

        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("customLobbies:get");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("customLobbies:update", { autoRefresh: true });
    });

    it("should expose auth API", async () => {
        await import("@preload/preload");

        mockWindow.auth.login(false);
        mockWindow.auth.logout();
        mockWindow.auth.hasCredentials();
        mockWindow.auth.getState();
        mockWindow.auth.getIdentity();
        const unsubscribe = mockWindow.auth.onBrowserLaunch(vi.fn());

        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("auth:login", false);
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("auth:identity");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("auth:logout");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("auth:hasCredentials");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("auth:state");
        expect(listenersFor("auth:browserLaunch")).toHaveLength(1);
        unsubscribe();
        expect(mockIpcRenderer.removeListener).toHaveBeenCalledWith("auth:browserLaunch", expect.any(Function));
    });

    it("should expose engine API", async () => {
        await import("@preload/preload");

        mockWindow.engine.listAvailableVersions();
        mockWindow.engine.downloadEngine("v1");
        mockWindow.engine.isVersionInstalled("v1");
        mockWindow.engine.uninstallVersion({});

        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("engine:listAvailableVersions");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("engine:downloadEngine", "v1");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("engine:isVersionInstalled", "v1");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("engine:uninstallVersion", {});
    });

    it("should expose game API", async () => {
        await import("@preload/preload");

        mockWindow.game.downloadGame("v1");
        mockWindow.game.getScenarios("v1");
        mockWindow.game.getInstalledVersions();
        mockWindow.game.isVersionInstalled("v1");
        mockWindow.game.uninstallVersion("v1");
        mockWindow.game.launchMultiplayer({});
        mockWindow.game.launchScript("script", "gameV", "engineV");

        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("game:downloadGame", "v1");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("game:getScenarios", "v1");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("game:getInstalledVersions");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("game:isVersionInstalled", "v1");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("game:uninstallVersion", "v1");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("game:launchMultiplayer", {});
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("game:launchScript", "script", "gameV", "engineV");
    });

    it("should expose maps API", async () => {
        await import("@preload/preload");

        mockWindow.maps.downloadMaps(["map1", "map2"]);
        mockWindow.maps.isVersionInstalled("map1");
        mockWindow.maps.fetchAllMaps();
        mockWindow.maps.fetchMapImages("imgsrc");

        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("maps:downloadMaps", ["map1", "map2"]);
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("maps:isVersionInstalled", "map1");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("maps:online:fetchAllMaps");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("maps:online:fetchMapImages", "imgsrc");
    });

    it("should expose content API", async () => {
        await import("@preload/preload");

        mockWindow.content.missing([{ type: "map", id: "Quicksilver" }]);
        mockWindow.content.state();
        mockWindow.content.ensure([{ type: "map", id: "Quicksilver" }]);
        mockWindow.content.remove([{ type: "map", id: "Quicksilver" }]);

        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("content:missing", [{ type: "map", id: "Quicksilver" }]);
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("content:state");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("content:ensure", [{ type: "map", id: "Quicksilver" }]);
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("content:remove", [{ type: "map", id: "Quicksilver" }]);
        expect(typeof mockWindow.content.onChanged).toBe("function");
        expect(typeof mockWindow.content.onSettled).toBe("function");
    });

    it("should expose misc API", async () => {
        await import("@preload/preload");

        mockWindow.misc.getNewsRssFeed(5);
        mockWindow.misc.getDevlogRssFeed(3);

        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("misc:getNewsRssFeed", 5);
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("misc:getDevlogRssFeed", 3);
    });

    it("should expose singleplayer API", async () => {
        await import("@preload/preload");

        mockWindow.singleplayer.list();
        mockWindow.singleplayer.getSaves();
        mockWindow.singleplayer.recordResult("campaign", "official", "official", "sample-campaign", { missionId: "mission01", outcome: "victory" });
        mockWindow.singleplayer.setDifficulty("scenario", "official", "official", "sample-scenario", "Hard");
        mockWindow.singleplayer.deleteSave("tutorial", "custom", "custom", "sample-tutorial");
        mockWindow.singleplayer.deleteAllSaves();

        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("singleplayer:list");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("singleplayer:getSaves");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("singleplayer:recordResult", "campaign", "official", "official", "sample-campaign", {
            missionId: "mission01",
            outcome: "victory",
        });
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("singleplayer:setDifficulty", "scenario", "official", "official", "sample-scenario", "Hard");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("singleplayer:deleteSave", "tutorial", "custom", "custom", "sample-tutorial");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("singleplayer:deleteAllSaves");
    });

    it("should pass save changes from main to the singleplayer callback", async () => {
        await import("@preload/preload");
        const callback = vi.fn();
        const change = { item: { kind: "campaign", source: "official", rootId: "official", id: "sample-campaign" }, save: undefined };

        mockWindow.singleplayer.onSaveChanged(callback);
        const [dispatch] = listenersFor("singleplayer:saveChanged");
        dispatch({}, change);

        expect(callback).toHaveBeenCalledWith(change);
    });

    it("should expose engineSettings API", async () => {
        await import("@preload/preload");

        mockWindow.engineSettings.get();
        mockWindow.engineSettings.set("snd_volmaster", "48");
        mockWindow.engineSettings.reset("ui_scale");

        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("engineSettings:get");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("engineSettings:set", "snd_volmaster", "48");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("engineSettings:reset", "ui_scale");
    });

    it("should pass engine settings changes from main to the callback", async () => {
        await import("@preload/preload");
        const callback = vi.fn();
        const view = { status: { usable: true }, overrides: {}, clientDefaults: {}, engineDefaults: {} };

        mockWindow.engineSettings.onChanged(callback);
        const [dispatch] = listenersFor("engineSettings:changed");
        dispatch({}, view);

        expect(callback).toHaveBeenCalledWith(view);
    });

    it("should expose barNavigation API", async () => {
        await import("@preload/preload");

        mockWindow.barNavigation.signalReady();
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("renderer:ready");
        expect(typeof mockWindow.barNavigation.onNavigateTo).toBe("function");
    });

    it("should expose tachyon API", async () => {
        await import("@preload/preload");

        mockWindow.tachyon.isConnected();
        mockWindow.tachyon.connect();
        mockWindow.tachyon.disconnect();
        mockWindow.tachyon.dropConnection();
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("tachyon:isConnected");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("tachyon:connect");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("tachyon:disconnect");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("tachyon:dropConnection");
        expect(typeof mockWindow.tachyon.request).toBe("function");
        expect(typeof mockWindow.tachyon.requestStructured).toBe("function");
        expect(typeof mockWindow.tachyon.onConnected).toBe("function");
        expect(typeof mockWindow.tachyon.onDisconnected).toBe("function");
        expect(typeof mockWindow.tachyon.onEvent).toBe("function");
        expect(typeof mockWindow.tachyon.onBattleStart).toBe("function");
    });

    it("should route tachyon events to the callbacks registered for that command", async () => {
        await import("@preload/preload");

        const partyUpdated = vi.fn();
        const lobbyUpdated = vi.fn();
        mockWindow.tachyon.onEvent("party/updated", partyUpdated);
        mockWindow.tachyon.onEvent("lobby/updated", lobbyUpdated);

        const [dispatch] = listenersFor("tachyon:event");
        dispatch({}, { type: "event", commandId: "party/updated", messageId: "1", data: { id: "p1" } });

        expect(partyUpdated).toHaveBeenCalledWith({ id: "p1" });
        expect(lobbyUpdated).not.toHaveBeenCalled();
    });

    it("should pass the whole event to callbacks when it carries no data", async () => {
        await import("@preload/preload");

        const callback = vi.fn();
        mockWindow.tachyon.onEvent("matchmaking/lost", callback);

        const event = { type: "event", commandId: "matchmaking/lost", messageId: "1" };
        const [dispatch] = listenersFor("tachyon:event");
        dispatch({}, event);

        expect(callback).toHaveBeenCalledWith(event);
    });

    it("should listen for tachyon events once however many subscriptions there are", async () => {
        await import("@preload/preload");

        mockWindow.tachyon.onEvent("party/updated", vi.fn());
        mockWindow.tachyon.onEvent("party/removed", vi.fn());
        mockWindow.tachyon.onEvent("lobby/updated", vi.fn());

        expect(listenersFor("tachyon:event")).toHaveLength(1);
    });

    it("should stop delivering a tachyon event once unsubscribed", async () => {
        await import("@preload/preload");

        const callback = vi.fn();
        const unsubscribe = mockWindow.tachyon.onEvent("party/updated", callback);

        unsubscribe();

        const [dispatch] = listenersFor("tachyon:event");
        dispatch({}, { type: "event", commandId: "party/updated", messageId: "1", data: { id: "p1" } });

        expect(callback).not.toHaveBeenCalled();
    });

    it("should hand back an unsubscribe from other event subscriptions", async () => {
        await import("@preload/preload");

        const callback = vi.fn();
        const unsubscribe = mockWindow.mainWindow.onScaleRangeChanged(callback);

        const [listener] = listenersFor("mainWindow:scaleRangeChanged");
        listener({}, { min: 0.75, max: 2.5, os: 1 });

        unsubscribe();

        expect(callback).toHaveBeenCalledWith({ min: 0.75, max: 2.5, os: 1 });
        expect(mockIpcRenderer.removeListener).toHaveBeenCalledWith("mainWindow:scaleRangeChanged", listener);
    });

    it("should expose autoUpdater API", async () => {
        await import("@preload/preload");

        mockWindow.autoUpdater.checkForUpdates();
        mockWindow.autoUpdater.downloadUpdate();
        mockWindow.autoUpdater.quitAndInstall();
        mockWindow.autoUpdater.installUpdates();
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("autoUpdater:checkForUpdates");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("autoUpdater:downloadUpdate");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("autoUpdater:quitAndInstall");
        expect(mockIpcRenderer.invoke).toHaveBeenCalledWith("autoUpdater:installUpdates");
        expect(typeof mockWindow.autoUpdater.onDownloadUpdateProgress).toBe("function");
    });

    it("should expose notifications API", async () => {
        await import("@preload/preload");
        expect(typeof mockWindow.notifications.onShowAlert).toBe("function");
    });
});
