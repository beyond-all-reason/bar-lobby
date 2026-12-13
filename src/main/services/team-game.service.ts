// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { contentAPI } from "@main/content/content-api";
import { gameAPI } from "@main/game/game";
import { settingsService } from "@main/services/settings.service";
import { readStatus, TeamGameError, updateTeamGame } from "@main/team-game/team-game";
import { ipcMain, type BarIpcWebContents } from "@main/typed-ipc";
import { overIpc } from "@main/utils/over-ipc";
import { DEFAULT_TEAM_GAME_REPOSITORY, type TeamGameStatus, type TeamGameUpdate } from "@shared/team-game";

const PROGRESS_INTERVAL_MS = 250;

function requireDevMode() {
    if (!settingsService.getSettings().devMode) throw new TeamGameError("dev_mode_only", "Team game is dev mode only");
}

async function getStatus(): Promise<TeamGameStatus> {
    requireDevMode();

    return readStatus();
}

async function update(webContents: BarIpcWebContents): Promise<TeamGameUpdate> {
    requireDevMode();
    if (gameAPI.isBusy()) throw new TeamGameError("game_running", "Close the game before updating it");
    const { teamGameRepository, teamGameBranch } = settingsService.getSettings();
    let sentAt = 0;
    const result = await updateTeamGame(teamGameRepository.trim() || DEFAULT_TEAM_GAME_REPOSITORY, teamGameBranch.trim(), (progress) => {
        // Git reports progress many times a second; each new step is always sent.
        if (progress.line && Date.now() - sentAt < PROGRESS_INTERVAL_MS) return;
        sentAt = Date.now();
        webContents.send("teamGame:progress", progress);
    });
    webContents.send("teamGame:progress", { step: "rescan" });
    await contentAPI.rescanLocalGames();

    return result;
}

const reasonOf = (err: unknown) => (err instanceof TeamGameError ? err.reason : "update_failed");

function registerIpcHandlers(webContents: BarIpcWebContents) {
    ipcMain.handle("teamGame:getStatus", () => overIpc(getStatus, reasonOf));
    ipcMain.handle("teamGame:update", () => overIpc(() => update(webContents), reasonOf));
}

export const teamGameService = { getStatus, update, registerIpcHandlers };
