// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { GameVersion } from "@main/content/game/game-version";
import type { BattleWithMetadata } from "@main/game/battle/battle-types";
import type { Replay } from "@main/replays/replay";
import { contentApi } from "@renderer/api/content";
import { gameApi } from "@renderer/api/game";
import { IpcCallError } from "@renderer/api/ipc-call";
import { isAlreadyReportedContentFailure } from "@renderer/logic/contents";
import { ui } from "@renderer/logic/ui";
import { GameStatus, gameActions, gameStore } from "@renderer/store/game.store";
import { infosStore } from "@renderer/store/infos.store";

async function refreshStore() {
    const installedVersions = await gameApi.getInstalledVersions();
    gameActions.addVersions(installedVersions);

    // The last version provided is always the default "selected" version,
    // unless the install's own default game is installed.
    const installDefault = infosStore.installDefaults?.game;
    const matchedDefault = installDefault ? gameStore.availableGameVersions.get(installDefault) : undefined;
    const fallback = installedVersions.length > 0 ? installedVersions[installedVersions.length - 1] : gameStore.selectedGameVersion;

    gameActions.selectVersion(matchedDefault ?? fallback);
}

export function selectGameVersion(version?: GameVersion | string) {
    const resolved = typeof version === "string" ? gameStore.availableGameVersions.get(version) : version;
    gameActions.selectVersion(resolved);
}

export async function refreshGame() {
    gameActions.clearVersions();
    await refreshStore();
}

export async function downloadGame(version: string) {
    try {
        await gameApi.downloadGame(version);
        await refreshStore();
    } catch (error) {
        if (!(error instanceof IpcCallError)) {
            console.error(`DownloadGame for ${version} failed:`, error);
        }
        if (!isAlreadyReportedContentFailure(error)) {
            ui.gameDownloadFailed();
        }
    }
}

export async function startBattle(battle: BattleWithMetadata) {
    try {
        gameActions.setStatus(GameStatus.LOADING);
        await gameApi.launchBattle(battle);
        gameActions.setStatus(GameStatus.RUNNING);
    } catch (error) {
        if (!(error instanceof IpcCallError)) {
            console.error("Failed to start battle:", error);
        }
        gameActions.setStatus(GameStatus.CLOSED);
        if (!isAlreadyReportedContentFailure(error)) {
            ui.gameLaunchFailed("startBattle");
        }
    }
}

export async function launchScript(script: string, gameVersion: string, engineVersion: string) {
    try {
        gameActions.setStatus(GameStatus.LOADING);
        await gameApi.launchScript(script, gameVersion, engineVersion);
        gameActions.setStatus(GameStatus.RUNNING);
    } catch (error) {
        if (!(error instanceof IpcCallError)) {
            console.error("Failed to launch script:", error);
        }
        gameActions.setStatus(GameStatus.CLOSED);
        if (!isAlreadyReportedContentFailure(error)) {
            ui.gameLaunchFailed("launchScript");
        }
    }
}

export async function watchReplay(replay: Replay) {
    try {
        gameActions.setStatus(GameStatus.LOADING);
        await gameApi.launchReplay(replay);
        gameActions.setStatus(GameStatus.RUNNING);
    } catch (error) {
        if (!(error instanceof IpcCallError)) {
            console.error("Failed to watch replay:", error);
        }
        gameActions.setStatus(GameStatus.CLOSED);
        if (!isAlreadyReportedContentFailure(error)) {
            ui.gameLaunchFailed("watchReplay");
        }
    }
}

export async function initGameLogic() {
    if (gameStore.isInitialized) {
        console.warn("Game store is already initialized. Skipping initialization.");
        return;
    }

    await refreshStore();
    contentApi.onSettled(async (refs) => {
        if (refs.some((ref) => ref.type === "game")) {
            await refreshStore().catch(() => {
                // gameApi.getInstalledVersions already logs the IPC failure.
            });
        }
    });
    gameApi.onLaunched(() => {
        console.debug("Game loaded");
        gameActions.setStatus(GameStatus.RUNNING);
    });
    gameApi.onClosed(() => {
        console.debug("Game closed");
        gameActions.setStatus(GameStatus.CLOSED);
    });
    gameActions.initialized();
}
