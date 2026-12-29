// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { BattleWithMetadata } from "@main/game/battle/battle-types";
import type { MultiplayerLaunchSettings } from "@main/game/game";
import type { Replay } from "@main/replays/replay";
import { ipcCall } from "@renderer/api/ipc-call";

export const gameApi = {
    getInstalledVersions: () => ipcCall("game:getInstalledVersions", () => window.game.getInstalledVersions()),
    downloadGame: (version: string) => ipcCall("game:downloadGame", () => window.game.downloadGame(version)),
    getScenarios: (version: string) => ipcCall("game:getScenarios", () => window.game.getScenarios(version)),
    launchMultiplayer: (settings: MultiplayerLaunchSettings) => ipcCall("game:launchMultiplayer", () => window.game.launchMultiplayer(settings)),
    launchBattle: (battle: BattleWithMetadata) => ipcCall("game:launchBattle", () => window.game.launchBattle(battle)),
    launchScript: (script: string, gameVersion: string, engineVersion: string) => ipcCall("game:launchScript", () => window.game.launchScript(script, gameVersion, engineVersion)),
    launchReplay: (replay: Replay) => ipcCall("game:launchReplay", () => window.game.launchReplay(replay)),
    onLaunched: (handler: () => void) => window.game.onGameLaunched(handler),
    onClosed: (handler: () => void) => window.game.onGameClosed(handler),
};
