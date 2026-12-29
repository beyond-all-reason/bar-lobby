// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { contextBridge, type IpcRendererEvent } from "electron";
import { ipcRenderer, IpcResult, type IPCEvents } from "@main/typed-ipc";
import { ContentRef } from "@main/content/content-ref";
import { ContentPresence, ContentState, RefusedContent } from "@main/content/content-state";
import { Replay } from "@main/replays/replay";
import { OnlineReplayDetails, OnlineReplayOverview } from "@main/replays/online-replays";
import { Settings } from "@main/services/settings.service";
import type { CustomLobbiesPreferences } from "@main/services/custom-lobbies.service";
import { EngineVersion } from "@main/content/engine/engine-version";
import { GameVersion } from "@main/content/game/game-version";
import { MapData, MapDownloadData } from "@main/content/maps/map-data";
import { DownloadInfo } from "@main/content/downloads";
import { Info } from "@main/services/info.service";
import { BattleWithMetadata } from "@main/game/battle/battle-types";
import { GetCommandData, GetCommandIds, GetCommands } from "tachyon-protocol";
import type { BattleStartRequestData } from "tachyon-protocol/types";
import { MultiplayerLaunchSettings } from "@main/game/game";
import { logLevels } from "@shared/log-levels";
import { Config } from "@main/services/config.service";
import { AuthState } from "@main/services/auth.service";
import { StoredIdentity } from "@main/model/user";
import type { MissionEnded } from "@shared/content/mission-result";
import type { SaveChange, ReportedResult, SingleplayerSave, SingleplayerSaves } from "@shared/content/save";
import type { SuspendedChange, SuspendedMission } from "@shared/content/suspended-mission";
import type { EngineSettingsView } from "@shared/engine-settings/view";
import type { LegalDocument, LegalDocumentId } from "@shared/legal";
import type { SteamStatus, SteamTicketCheck } from "@shared/steam";
import type { LinkCandidates, LinkStatus, SignInResult } from "@shared/auth";
import type { TeamGameEditor, TeamGameProgress, TeamGameStatus, TeamGameUpdate } from "@shared/team-game";
import type { InsufficientSpace } from "@shared/disk-space";
import type { ChosenVersions, ContentSource, SingleplayerContent, SingleplayerKind } from "@shared/content/singleplayer";

function subscribe<K extends keyof IPCEvents>(channel: K, callback: (...args: Parameters<IPCEvents[K]>) => void): () => void {
    const listener = (_event: IpcRendererEvent, ...args: Parameters<IPCEvents[K]>) => callback(...args);
    ipcRenderer.on(channel, listener);

    return () => {
        ipcRenderer.removeListener(channel, listener);
    };
}

const logApi = {
    purge: (): Promise<string[]> => ipcRenderer.invoke("log:purge"),
    pack: (): Promise<string> => ipcRenderer.invoke("log:pack"),
    upload: (): Promise<string> => ipcRenderer.invoke("log:upload"),
    log: (fileName: string, level: logLevels, msg: string): Promise<void> => ipcRenderer.invoke("log:log", fileName, level, msg),
};
export type LogApi = typeof logApi;
contextBridge.exposeInMainWorld("log", logApi);

const infoApi = {
    getInfo: (): Promise<Info> => ipcRenderer.invoke("info:get"),
};
export type InfoApi = typeof infoApi;
contextBridge.exposeInMainWorld("info", infoApi);

const mainWindowApi = {
    setFullscreen: (flag: boolean): Promise<void> => ipcRenderer.invoke("mainWindow:setFullscreen", flag),
    setMaximized: (flag: boolean): Promise<void> => ipcRenderer.invoke("mainWindow:setMaximized", flag),
    setSize: (width: number, height: number): Promise<void> => ipcRenderer.invoke("mainWindow:setSize", width, height),
    setUiScale: (scale: number | null): Promise<void> => ipcRenderer.invoke("mainWindow:setUiScale", scale),
    getScaleRange: (): Promise<{ min: number; max: number; os: number }> => ipcRenderer.invoke("mainWindow:getScaleRange"),
    onScaleRangeChanged: (callback: (range: { min: number; max: number; os: number }) => void) => subscribe("mainWindow:scaleRangeChanged", callback),
    getDisplays: (): Promise<
        Array<{
            index: number;
            id: number;
            label: string;
            primary: boolean;
            current: boolean;
            scaleFactor: number;
            workArea: { width: number; height: number };
            size: { width: number; height: number };
        }>
    > => ipcRenderer.invoke("mainWindow:getDisplays"),
    setDisplay: (id: number): Promise<void> => ipcRenderer.invoke("mainWindow:setDisplay", id),
    onWindowStateChanged: (callback: (state: { maximized: boolean; size: { width: number; height: number } | null; displayId?: number }) => void) =>
        subscribe("mainWindow:windowStateChanged", callback),
    onUiScaleNudged: (callback: (scale: number | null) => void) => subscribe("mainWindow:uiScaleNudged", callback),
    flashFrame: (flag: boolean): Promise<void> => ipcRenderer.invoke("mainWindow:flashFrame", flag),
    minimize: (): Promise<void> => ipcRenderer.invoke("mainWindow:minimize"),
    isFullscreen: (): Promise<boolean> => ipcRenderer.invoke("mainWindow:isFullscreen"),
};
export type MainWindowApi = typeof mainWindowApi;
contextBridge.exposeInMainWorld("mainWindow", mainWindowApi);

const shellApi = {
    openStateDir: (): Promise<IpcResult> => ipcRenderer.invoke("shell:openStateDir"),
    openAssetsDir: (): Promise<IpcResult> => ipcRenderer.invoke("shell:openAssetsDir"),
    openSettingsFile: (): Promise<IpcResult> => ipcRenderer.invoke("shell:openSettingsFile"),
    openStartScript: (): Promise<IpcResult> => ipcRenderer.invoke("shell:openStartScript"),
    openReplaysDir: (): Promise<IpcResult> => ipcRenderer.invoke("shell:openReplaysDir"),
    showReplayInFolder: (fileName: string): Promise<IpcResult> => ipcRenderer.invoke("shell:showReplayInFolder", fileName),
    openConfigFile: (): Promise<IpcResult> => ipcRenderer.invoke("shell:openConfigFile"),
    // External
    openInBrowser: (url: string): Promise<IpcResult> => ipcRenderer.invoke("shell:openInBrowser", url),
};
export type ShellApi = typeof shellApi;
contextBridge.exposeInMainWorld("shell", shellApi);

const replaysApi = {
    sync: (replays: string[]): Promise<void> => ipcRenderer.invoke("replays:sync", replays),
    delete: (fileName: string): Promise<void> => ipcRenderer.invoke("replays:delete", fileName),
    searchOnlineByPlayer: (username: string, limit: number): Promise<IpcResult<OnlineReplayOverview[]>> => ipcRenderer.invoke("replays:searchOnlineByPlayer", username, limit),
    getOnline: (replayId: string): Promise<IpcResult<OnlineReplayDetails>> => ipcRenderer.invoke("replays:getOnline", replayId),

    // Events
    onReplayCachingStarted: (callback: (filename: string) => void) => subscribe("replays:replayCachingStarted", callback),
    onReplayCached: (callback: (replay: Replay) => void) => subscribe("replays:replayCached", callback),
    onReplayDeleted: (callback: (filename: string) => void) => subscribe("replays:replayDeleted", callback),
    onHighlightOpened: (callback: (fileNames: string[]) => void) => subscribe("replays:highlightOpened", callback),
};
export type ReplaysApi = typeof replaysApi;
contextBridge.exposeInMainWorld("replays", replaysApi);

const settingsApi = {
    getSettings: (): Promise<Settings> => ipcRenderer.invoke("settings:get"),
    updateSettings: (settings: Partial<Settings>): Promise<Partial<Settings>> => ipcRenderer.invoke("settings:update", settings),
    resetSettings: (): Promise<IpcResult<Settings>> => ipcRenderer.invoke("settings:reset"),
};
export type SettingsApi = typeof settingsApi;
contextBridge.exposeInMainWorld("settings", settingsApi);

const customLobbiesApi = {
    get: (): Promise<CustomLobbiesPreferences> => ipcRenderer.invoke("customLobbies:get"),
    update: (data: Partial<CustomLobbiesPreferences>): Promise<Partial<CustomLobbiesPreferences>> => ipcRenderer.invoke("customLobbies:update", data),
};
export type CustomLobbiesApi = typeof customLobbiesApi;
contextBridge.exposeInMainWorld("customLobbies", customLobbiesApi);

const configApi = {
    getConfig: (): Promise<Config> => ipcRenderer.invoke("config:get"),
    fetchConfig: (): Promise<void> => ipcRenderer.invoke("config:fetch"),
};
export type ConfigApi = typeof configApi;
contextBridge.exposeInMainWorld("config", configApi);

const authApi = {
    login: (interactive?: boolean): Promise<SignInResult> => ipcRenderer.invoke("auth:login", interactive),
    logout: (): Promise<void> => ipcRenderer.invoke("auth:logout"),
    hasCredentials: (): Promise<boolean> => ipcRenderer.invoke("auth:hasCredentials"),
    getState: (): Promise<AuthState> => ipcRenderer.invoke("auth:state"),
    getIdentity: (): Promise<StoredIdentity | undefined> => ipcRenderer.invoke("auth:identity"),
    getLinkStatus: (): Promise<IpcResult<LinkStatus>> => ipcRenderer.invoke("auth:link:status"),
    beginLink: (): Promise<IpcResult<LinkCandidates>> => ipcRenderer.invoke("auth:link:begin"),
    confirmLink: (): Promise<IpcResult> => ipcRenderer.invoke("auth:link:confirm"),
    cancelLink: (): Promise<IpcResult> => ipcRenderer.invoke("auth:link:cancel"),
    dismissLinkPrompt: (): Promise<IpcResult> => ipcRenderer.invoke("auth:link:dismissPrompt"),

    onChanged: (callback: (state: AuthState) => void) => subscribe("auth:changed", callback),
};
export type AuthApi = typeof authApi;
contextBridge.exposeInMainWorld("auth", authApi);

const contentApi = {
    missing: (refs: ContentRef[]): Promise<ContentRef[]> => ipcRenderer.invoke("content:missing", refs),
    state: (): Promise<ContentState[]> => ipcRenderer.invoke("content:state"),
    ensure: (refs: ContentRef[]): Promise<void> => ipcRenderer.invoke("content:ensure", refs),
    remove: (refs: ContentRef[]): Promise<void> => ipcRenderer.invoke("content:remove", refs),

    onChanged: (callback: (state: ContentState[]) => void) => subscribe("content:changed", callback),
    onSettled: (callback: (refs: ContentPresence[]) => void) => subscribe("content:settled", callback),
    onRefused: (callback: (refused: RefusedContent) => void) => subscribe("content:refused", callback),
    onInsufficientSpace: (callback: (shortfall: InsufficientSpace) => void) => subscribe("content:insufficientSpace", callback),

    preloadPool: (): Promise<void> => ipcRenderer.invoke("content:preloadPool"),
    onPoolPrefetch: (callback: (downloadInfo: DownloadInfo | null) => void) => subscribe("content:poolPrefetch", callback),
};
export type ContentApi = typeof contentApi;
contextBridge.exposeInMainWorld("content", contentApi);

const engineApi = {
    listAvailableVersions: (): Promise<EngineVersion[]> => ipcRenderer.invoke("engine:listAvailableVersions"),
    downloadEngine: (version?: string): Promise<void | string> => ipcRenderer.invoke("engine:downloadEngine", version),
    isVersionInstalled: (id: string): Promise<boolean> => ipcRenderer.invoke("engine:isVersionInstalled", id),
    uninstallVersion: (version: EngineVersion): Promise<void> => ipcRenderer.invoke("engine:uninstallVersion", version),
};
export type EngineApi = typeof engineApi;
contextBridge.exposeInMainWorld("engine", engineApi);

const gameApi = {
    // Content
    downloadGame: (version: string): Promise<void> => ipcRenderer.invoke("game:downloadGame", version),
    getScenarios: (version: string) => ipcRenderer.invoke("game:getScenarios", version),
    getInstalledVersions: (): Promise<GameVersion[]> => ipcRenderer.invoke("game:getInstalledVersions"),
    isVersionInstalled: (version: string): Promise<boolean> => ipcRenderer.invoke("game:isVersionInstalled", version),
    uninstallVersion: (version: string): Promise<void> => ipcRenderer.invoke("game:uninstallVersion", version),

    // Game
    launchMultiplayer: (settings: MultiplayerLaunchSettings): Promise<void> => ipcRenderer.invoke("game:launchMultiplayer", settings),
    launchScript: (script: string, gameVersion: string, engineVersion: string): Promise<void> => ipcRenderer.invoke("game:launchScript", script, gameVersion, engineVersion),
    launchReplay: (replay: Replay) => ipcRenderer.invoke("game:launchReplay", replay),
    launchBattle: (battle: BattleWithMetadata) => ipcRenderer.invoke("game:launchBattle", battle),

    // Events
    onGameLaunched: (callback: () => void) => subscribe("game:launched", callback),
    onGameClosed: (callback: () => void) => subscribe("game:closed", callback),
};
export type GameApi = typeof gameApi;
contextBridge.exposeInMainWorld("game", gameApi);

const mapsApi = {
    // Content
    downloadMaps: (springNames: string[]): Promise<void> => ipcRenderer.invoke("maps:downloadMaps", springNames),
    getInstalledMapNames: (): Promise<string[]> => ipcRenderer.invoke("maps:getInstalledMapNames"),
    isVersionInstalled: (springName: string): Promise<boolean> => ipcRenderer.invoke("maps:isVersionInstalled", springName),

    // Online features
    fetchAllMaps: (): Promise<[MapData[], MapDownloadData[]]> => ipcRenderer.invoke("maps:online:fetchAllMaps"),
    fetchMapImages: (imageSource: string): Promise<ArrayBuffer | undefined> => ipcRenderer.invoke("maps:online:fetchMapImages", imageSource),

    // Events
    onMapAdded: (callback: (filename: string) => void) => subscribe("maps:mapAdded", callback),
    onMapDeleted: (callback: (filename: string) => void) => subscribe("maps:mapDeleted", callback),
};
export type MapsApi = typeof mapsApi;
contextBridge.exposeInMainWorld("maps", mapsApi);

const singleplayerApi = {
    // Rescans the content roots.
    list: (): Promise<IpcResult<SingleplayerContent>> => ipcRenderer.invoke("singleplayer:list"),
    getSaves: (): Promise<IpcResult<SingleplayerSaves>> => ipcRenderer.invoke("singleplayer:getSaves"),
    startSave: (kind: SingleplayerKind, source: ContentSource, rootId: string, id: string): Promise<IpcResult<SingleplayerSave>> =>
        ipcRenderer.invoke("singleplayer:startSave", kind, source, rootId, id),
    recordResult: (kind: SingleplayerKind, source: ContentSource, rootId: string, id: string, result: ReportedResult): Promise<IpcResult<SingleplayerSave>> =>
        ipcRenderer.invoke("singleplayer:recordResult", kind, source, rootId, id, result),
    setDifficulty: (kind: SingleplayerKind, source: ContentSource, rootId: string, id: string, difficulty: string): Promise<IpcResult<SingleplayerSave>> =>
        ipcRenderer.invoke("singleplayer:setDifficulty", kind, source, rootId, id, difficulty),
    deleteSave: (kind: SingleplayerKind, source: ContentSource, rootId: string, id: string): Promise<IpcResult> => ipcRenderer.invoke("singleplayer:deleteSave", kind, source, rootId, id),
    deleteAllSaves: (): Promise<IpcResult> => ipcRenderer.invoke("singleplayer:deleteAllSaves"),
    launch: (kind: SingleplayerKind, source: ContentSource, rootId: string, id: string, missionId: string | undefined, playerName: string, chosenVersions: ChosenVersions): Promise<IpcResult> =>
        ipcRenderer.invoke("singleplayer:launch", kind, source, rootId, id, missionId, playerName, chosenVersions),
    // Every change to a save, including ones main made itself.
    onSaveChanged: (callback: (change: SaveChange) => void) => subscribe("singleplayer:saveChanged", callback),
    getSuspended: (): Promise<IpcResult<SuspendedMission[]>> => ipcRenderer.invoke("singleplayer:getSuspended"),
    continueMission: (kind: SingleplayerKind, source: ContentSource, rootId: string, id: string): Promise<IpcResult> => ipcRenderer.invoke("singleplayer:continueMission", kind, source, rootId, id),
    deleteSuspended: (kind: SingleplayerKind, source: ContentSource, rootId: string, id: string): Promise<IpcResult> => ipcRenderer.invoke("singleplayer:deleteSuspended", kind, source, rootId, id),
    // Every change to a suspended mission, such as one kept when a game closes.
    onSuspendedChanged: (callback: (change: SuspendedChange) => void) => subscribe("singleplayer:suspendedChanged", callback),
    // Every mission's game once it has closed, with its result if the mission was won or lost.
    onMissionEnded: (callback: (ended: MissionEnded) => void) => subscribe("singleplayer:missionEnded", callback),
};
export type SingleplayerApi = typeof singleplayerApi;
contextBridge.exposeInMainWorld("singleplayer", singleplayerApi);

const engineSettingsApi = {
    get: (): Promise<IpcResult<EngineSettingsView>> => ipcRenderer.invoke("engineSettings:get"),
    set: (key: string, value: string): Promise<IpcResult<EngineSettingsView>> => ipcRenderer.invoke("engineSettings:set", key, value),
    reset: (key: string): Promise<IpcResult<EngineSettingsView>> => ipcRenderer.invoke("engineSettings:reset", key),
    // Every change, including ones a game made.
    onChanged: (callback: (view: EngineSettingsView) => void) => subscribe("engineSettings:changed", callback),
};
export type EngineSettingsApi = typeof engineSettingsApi;
contextBridge.exposeInMainWorld("engineSettings", engineSettingsApi);

// Each answers with every document as main kept it.
const legalApi = {
    getDocuments: (): Promise<IpcResult<LegalDocument[]>> => ipcRenderer.invoke("legal:getDocuments"),
    accept: (id: LegalDocumentId, version: string, locale: string): Promise<IpcResult<LegalDocument[]>> => ipcRenderer.invoke("legal:accept", id, version, locale),
    postpone: (id: LegalDocumentId, version: string): Promise<IpcResult<LegalDocument[]>> => ipcRenderer.invoke("legal:postpone", id, version),
};
export type LegalApi = typeof legalApi;
contextBridge.exposeInMainWorld("legal", legalApi);

const steamApi = {
    getStatus: (): Promise<SteamStatus> => ipcRenderer.invoke("steam:getStatus"),
    // Dev mode only. Reports the ticket's length and first characters, never the ticket.
    checkWebApiTicket: (): Promise<IpcResult<SteamTicketCheck>> => ipcRenderer.invoke("steam:checkWebApiTicket"),
};
export type SteamApi = typeof steamApi;
contextBridge.exposeInMainWorld("steam", steamApi);

// Dev mode only.
const teamGameApi = {
    getStatus: (): Promise<IpcResult<TeamGameStatus>> => ipcRenderer.invoke("teamGame:getStatus"),
    update: (): Promise<IpcResult<TeamGameUpdate>> => ipcRenderer.invoke("teamGame:update"),
    launchEditor: (editor: TeamGameEditor): Promise<IpcResult<void>> => ipcRenderer.invoke("teamGame:launchEditor", editor),
    onProgress: (callback: (progress: TeamGameProgress) => void) => subscribe("teamGame:progress", callback),
};
export type TeamGameApi = typeof teamGameApi;
contextBridge.exposeInMainWorld("teamGame", teamGameApi);

const miscApi = {
    getNewsRssFeed: (numberOfNews: number) => ipcRenderer.invoke("misc:getNewsRssFeed", numberOfNews),
    getDevlogRssFeed: (numberOfNews: number) => ipcRenderer.invoke("misc:getDevlogRssFeed", numberOfNews),
};
export type MiscApi = typeof miscApi;
contextBridge.exposeInMainWorld("misc", miscApi);

const barNavigationApi = {
    onNavigateTo: (callback: (target: string) => void) => subscribe("navigation:navigateTo", callback),
    signalReady: (): Promise<void> => ipcRenderer.invoke("renderer:ready"),
};

export type BarNavigationApi = typeof barNavigationApi;
contextBridge.exposeInMainWorld("barNavigation", barNavigationApi);

const pathsApi = {
    selectFolder: (): Promise<string | null> => ipcRenderer.invoke("paths:selectFolder"),
    selectImages: (): Promise<string[]> => ipcRenderer.invoke("paths:selectImages"),
    moveAndChangePath: (newPath: string): Promise<void> => ipcRenderer.invoke("paths:moveAndChangePath", newPath),
    copyAndChangePath: (newPath: string): Promise<void> => ipcRenderer.invoke("paths:copyAndChangePath", newPath),
    changePath: (newPath: string): Promise<void> => ipcRenderer.invoke("paths:changePath", newPath),
    getCurrentAssetsPath: (): Promise<string> => ipcRenderer.invoke("paths:getCurrentAssetsPath"),
    onCopyProgress: (callback: (progress: { copied: number; total: number }) => void) => subscribe("paths:copyProgress", callback),
};
export type PathsApi = typeof pathsApi;
contextBridge.exposeInMainWorld("paths", pathsApi);

// Tachyon API
function request<C extends GetCommandIds<"user", "server", "request">>(
    ...args: GetCommandData<GetCommands<"user", "server", "request", C>> extends never ? [commandId: C] : [commandId: C, data: GetCommandData<GetCommands<"user", "server", "request", C>>]
): Promise<Extract<GetCommands<"server", "user", "response", C>, { status: "success" }>> {
    // The return value is a generic TachyonResponse in the IPC interface.
    // For consumers we cast it to the correct type based on the commandId.
    return ipcRenderer.invoke("tachyon:request", ...args) as Promise<Extract<GetCommands<"server", "user", "response", C>, { status: "success" }>>;
}

// Protocol failures must not cross the context bridge as thrown Errors, which would strip the
// failure reason and details. The renderer wrapper in @renderer/api/tachyon rebuilds the error.
function requestStructured<C extends GetCommandIds<"user", "server", "request">>(
    ...args: GetCommandData<GetCommands<"user", "server", "request", C>> extends never ? [commandId: C] : [commandId: C, data: GetCommandData<GetCommands<"user", "server", "request", C>>]
): Promise<GetCommands<"server", "user", "response", C>> {
    return ipcRenderer.invoke("tachyon:requestStructured", ...args) as Promise<GetCommands<"server", "user", "response", C>>;
}

type TachyonEventId = GetCommandIds<"server", "user", "event">;
type TachyonEventData<C extends TachyonEventId> = GetCommandData<GetCommands<"server", "user", "event", C>>;

// Every subscription shares this one listener. Node warns once a channel passes ten listeners, and
// the renderer subscribes to far more tachyon events than that.
const tachyonEventCallbacks = new Map<string, Set<(data: unknown) => void>>();

ipcRenderer.on("tachyon:event", (_event, event) => {
    const data = "data" in event ? event.data : event;

    for (const callback of [...(tachyonEventCallbacks.get(event.commandId) ?? [])]) {
        callback(data);
    }
});

function onEvent<C extends TachyonEventId>(eventID: C, callback: (event: TachyonEventData<C>) => void): () => void {
    const callbacks = tachyonEventCallbacks.get(eventID) ?? new Set();
    tachyonEventCallbacks.set(eventID, callbacks);

    const handler = callback as (data: unknown) => void;
    callbacks.add(handler);

    return () => {
        callbacks.delete(handler);
    };
}

const tachyonApi = {
    isConnected: (): Promise<boolean> => ipcRenderer.invoke("tachyon:isConnected"),
    connect: (): Promise<void> => ipcRenderer.invoke("tachyon:connect"),
    disconnect: (): Promise<void> => ipcRenderer.invoke("tachyon:disconnect"),
    dropConnection: (): Promise<void> => ipcRenderer.invoke("tachyon:dropConnection"),

    // Requests
    // sendEvent: (event: TachyonEvent) => ipcRenderer.invoke("tachyon:sendEvent", event),
    request,
    requestStructured,

    // Events
    onConnected: (callback: () => void) => subscribe("tachyon:connected", callback),
    onDisconnected: (callback: () => void) => subscribe("tachyon:disconnected", callback),
    onEvent,
    onBattleStart: (callback: (data: BattleStartRequestData) => void) => subscribe("tachyon:battleStart", callback),
};
export type TachyonApi = typeof tachyonApi;
contextBridge.exposeInMainWorld("tachyon", tachyonApi);

const autoUpdaterApi = {
    checkForUpdates: (): Promise<boolean> => ipcRenderer.invoke("autoUpdater:checkForUpdates"),
    downloadUpdate: (): Promise<void> => ipcRenderer.invoke("autoUpdater:downloadUpdate"),
    quitAndInstall: (): Promise<void> => ipcRenderer.invoke("autoUpdater:quitAndInstall"),
    installUpdates: (): Promise<void> => ipcRenderer.invoke("autoUpdater:installUpdates"),

    // Events
    onDownloadUpdateProgress: (callback: (downloadInfo: DownloadInfo | null) => void) => subscribe("downloads:update:progress", callback),
};
export type AutoUpdaterApi = typeof autoUpdaterApi;
contextBridge.exposeInMainWorld("autoUpdater", autoUpdaterApi);

const notificationsApi = {
    // Events
    onShowAlert: (callback: (alertConfig: { text: string; severity?: "info" | "warning" | "error"; timeoutMs?: number }) => void) => subscribe("notifications:showAlert", callback),
};
export type NotificationsApi = typeof notificationsApi;
contextBridge.exposeInMainWorld("notifications", notificationsApi);
