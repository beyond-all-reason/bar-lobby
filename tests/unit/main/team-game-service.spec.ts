// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

const { settings, gameBusy, updateTeamGame, rescanLocalGames } = vi.hoisted(() => ({
    settings: { devMode: true, teamGameRepository: " https://github.com/example/game.git ", teamGameBranch: "team-release" },
    gameBusy: { current: false },
    updateTeamGame: vi.fn(),
    rescanLocalGames: vi.fn(),
}));

vi.mock("@main/services/settings.service", () => ({ settingsService: { getSettings: () => settings } }));
vi.mock("@main/game/game", () => ({ gameAPI: { isBusy: () => gameBusy.current } }));
vi.mock("@main/content/content-api", () => ({ contentAPI: { rescanLocalGames } }));
vi.mock("@main/typed-ipc", () => ({ ipcMain: { handle: vi.fn() } }));
vi.mock("@main/team-game/team-game", () => ({
    updateTeamGame,
    readStatus: vi.fn(),
    TeamGameError: class extends Error {
        constructor(
            readonly reason: string,
            message: string
        ) {
            super(message);
        }
    },
}));

import { teamGameService } from "@main/services/team-game.service";
import type { BarIpcWebContents } from "@main/typed-ipc";
import { DEFAULT_TEAM_GAME_REPOSITORY } from "@shared/team-game";

const webContents = { send: vi.fn() } as unknown as BarIpcWebContents;
const result = { status: { present: true } };

beforeEach(() => {
    settings.devMode = true;
    gameBusy.current = false;
    updateTeamGame.mockReset().mockResolvedValue(result);
    rescanLocalGames.mockReset();
});

describe("teamGameService.update", () => {
    it("updates from the saved repository and branch, then rescans the local games", async () => {
        expect(await teamGameService.update(webContents)).toBe(result);
        expect(updateTeamGame).toHaveBeenCalledWith("https://github.com/example/game.git", "team-release", expect.any(Function));
        expect(rescanLocalGames).toHaveBeenCalledOnce();
    });

    it("updates from the team's repository while the setting is empty", async () => {
        const saved = settings.teamGameRepository;
        settings.teamGameRepository = " ";
        await teamGameService.update(webContents);
        settings.teamGameRepository = saved;
        expect(updateTeamGame).toHaveBeenCalledWith(DEFAULT_TEAM_GAME_REPOSITORY, "team-release", expect.any(Function));
    });

    it("refuses outside dev mode, and while a game runs, starts or closes", async () => {
        settings.devMode = false;
        await expect(teamGameService.update(webContents)).rejects.toMatchObject({ reason: "dev_mode_only" });

        settings.devMode = true;
        gameBusy.current = true;
        await expect(teamGameService.update(webContents)).rejects.toMatchObject({ reason: "game_running" });
        expect(updateTeamGame).not.toHaveBeenCalled();
    });
});
