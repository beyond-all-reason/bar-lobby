// SPDX-FileCopyrightText: 2025 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { GameVersion } from "@main/content/game/game-version";
import { LuaOption } from "@main/content/game/lua-options";
import { Replay } from "@main/replays/replay";
import { BattleWithMetadata } from "@main/game/battle/battle-types";
import { notificationsApi } from "@renderer/api/notifications";
import { onContentSettled } from "@renderer/store/contents.store";
import { isEditionRefusal } from "@shared/edition";
import { insufficientSpaceOf } from "@shared/disk-space";
import { infosStore } from "@renderer/store/infos.store";
import { reactive, watch } from "vue";

export enum GameStatus {
    LOADING,
    RUNNING,
    CLOSED,
}

export const gameStore: {
    isInitialized: boolean;
    status: GameStatus;
    selectedGameVersion?: GameVersion;
    optionsMap?: Record<string, LuaOption & { section: string }>;
    availableGameVersions: Map<string, GameVersion>;
} = reactive({
    isInitialized: false,
    status: GameStatus.CLOSED,
    availableGameVersions: new Map(),
});

async function refreshStore() {
    const installedVersions = await window.game.getInstalledVersions();
    for (const version of installedVersions) {
        gameStore.availableGameVersions.set(version.gameVersion, version);
        // The last version provided is always the default "selected" version.
        gameStore.selectedGameVersion = version;
    }

    // The install's own default game wins over the last one listed.
    const installDefault = infosStore.installDefaults?.game;
    if (installDefault && gameStore.availableGameVersions.has(installDefault)) {
        gameStore.selectedGameVersion = gameStore.availableGameVersions.get(installDefault);
    }
}

watch(
    () => gameStore.selectedGameVersion,
    (latestGameVersion) => {
        if (latestGameVersion) {
            gameStore.optionsMap = latestGameVersion.luaOptionSections.reduce(
                (acc, section) => {
                    for (const option of section.options) {
                        acc[option.key] = { ...option, section: section.name };
                    }
                    return acc;
                },
                {} as Record<string, LuaOption & { section: string }>
            );
        }
    }
);

export async function refreshGameStore() {
    gameStore.availableGameVersions.clear();
    gameStore.selectedGameVersion = undefined;
    await refreshStore();
}

export async function downloadGame(version: string) {
    try {
        await window.game.downloadGame(version);
        await refreshStore();
    } catch (error) {
        console.error(`DownloadGame for ${version} failed:`, error);
        if (!isEditionRefusal(error) && !insufficientSpaceOf(error)) {
            notificationsApi.alert({ text: "Game download failed.", severity: "error" });
        }
    }
}

export async function startBattle(battle: BattleWithMetadata) {
    try {
        gameStore.status = GameStatus.LOADING;
        await window.game.launchBattle(battle);
        gameStore.status = GameStatus.RUNNING;
    } catch (error) {
        console.error("Failed to start battle:", error);
        gameStore.status = GameStatus.CLOSED;
        if (!isEditionRefusal(error) && !insufficientSpaceOf(error)) {
            notificationsApi.alert({ text: "startBattle failed", severity: "error" });
        }
    }
}

export async function launchScript(script: string, gameVersion: string, engineVersion: string) {
    try {
        gameStore.status = GameStatus.LOADING;
        await window.game.launchScript(script, gameVersion, engineVersion);
        gameStore.status = GameStatus.RUNNING;
    } catch (error) {
        console.error("Failed to launch script:", error);
        gameStore.status = GameStatus.CLOSED;
        if (!isEditionRefusal(error) && !insufficientSpaceOf(error)) {
            notificationsApi.alert({ text: "launchScript failed", severity: "error" });
        }
    }
}

export async function watchReplay(replay: Replay) {
    try {
        gameStore.status = GameStatus.LOADING;
        await window.game.launchReplay(replay);
        gameStore.status = GameStatus.RUNNING;
    } catch (error) {
        console.error("Failed to watch replay:", error);
        gameStore.status = GameStatus.CLOSED;
        if (!isEditionRefusal(error) && !insufficientSpaceOf(error)) {
            notificationsApi.alert({ text: "watchReplay failed", severity: "error" });
        }
    }
}

export async function initGameStore() {
    if (gameStore.isInitialized) {
        console.warn("Game store is already initialized. Skipping initialization.");
        return;
    }
    await refreshStore();
    onContentSettled(async (refs) => {
        if (refs.some((ref) => ref.type === "game")) {
            await refreshStore();
        }
    });
    window.game.onGameLaunched(() => {
        console.debug("Game loaded");
        gameStore.status = GameStatus.RUNNING;
    });
    window.game.onGameClosed(() => {
        console.debug("Game closed");
        gameStore.status = GameStatus.CLOSED;
    });
    gameStore.isInitialized = true;
}
