// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import * as path from "path";
import { WRITE_DATA_PATH } from "@main/config/app";
import { contentAPI } from "@main/content/content-api";
import { gameAPI } from "@main/game/game";
import { settingsService } from "@main/services/settings.service";
import { systemGit } from "@main/team-game/git";
import { readStatus, TeamGameError, updateTeamGame } from "@main/team-game/team-game";
import { ipcMain, type BarIpcWebContents } from "@main/typed-ipc";
import { extract7z } from "@main/utils/extract-7z";
import { overIpc } from "@main/utils/over-ipc";
import type { TeamGameStatus, TeamGameUpdate } from "@shared/team-game";

const gamesDir = () => path.join(WRITE_DATA_PATH, "games");

let running: Promise<TeamGameUpdate> | undefined;

function requireDevMode() {
    if (!settingsService.getSettings().devMode) throw new TeamGameError("dev_mode_only", "Team game is dev mode only");
}

async function getStatus(): Promise<TeamGameStatus> {
    requireDevMode();

    return readStatus({ git: systemGit, gamesDir: gamesDir() });
}

async function update(webContents: BarIpcWebContents, repository: string, branch: string): Promise<TeamGameUpdate> {
    requireDevMode();
    if (running) throw new TeamGameError("busy", "An update is already running");
    if (gameAPI.isGameRunning()) throw new TeamGameError("game_running", "Close the game before updating it");

    running = (async () => {
        const result = await updateTeamGame(repository.trim(), branch.trim(), {
            git: systemGit,
            gamesDir: gamesDir(),
            tilesetCache: path.join(WRITE_DATA_PATH, "tilesets"),
            extract: extract7z,
            onProgress: (progress) => webContents.send("teamGame:progress", progress),
        });
        webContents.send("teamGame:progress", { step: "rescan" });
        await contentAPI.rescanLocalGames();

        return result;
    })();
    try {
        return await running;
    } finally {
        running = undefined;
    }
}

const reasonOf = (err: unknown) => (err instanceof TeamGameError ? err.reason : "update_failed");

function registerIpcHandlers(webContents: BarIpcWebContents) {
    ipcMain.handle("teamGame:getStatus", () => overIpc(getStatus, reasonOf));
    ipcMain.handle("teamGame:update", (_, repository: string, branch: string) => overIpc(() => update(webContents, repository, branch), reasonOf));
}

export const teamGameService = { getStatus, update, registerIpcHandlers };
