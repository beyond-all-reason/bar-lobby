// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

const { settings, gameRunning, updateTeamGame, rescanLocalGames } = vi.hoisted(() => ({
    settings: { devMode: true },
    gameRunning: { current: false },
    updateTeamGame: vi.fn(),
    rescanLocalGames: vi.fn(),
}));

vi.mock("@main/services/settings.service", () => ({ settingsService: { getSettings: () => settings } }));
vi.mock("@main/game/game", () => ({ gameAPI: { isGameRunning: () => gameRunning.current } }));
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

const webContents = { send: vi.fn() } as unknown as BarIpcWebContents;
const result = { status: { present: true } };

beforeEach(() => {
    settings.devMode = true;
    gameRunning.current = false;
    updateTeamGame.mockReset().mockResolvedValue(result);
    rescanLocalGames.mockReset();
});

describe("teamGameService.update", () => {
    it("updates, then rescans the local games", async () => {
        expect(await teamGameService.update(webContents, " https://github.com/example/game.git ", "team-release")).toBe(result);
        expect(updateTeamGame).toHaveBeenCalledWith("https://github.com/example/game.git", "team-release", expect.any(Function));
        expect(rescanLocalGames).toHaveBeenCalledOnce();
    });

    it("refuses outside dev mode, while a game runs, and while another update runs", async () => {
        settings.devMode = false;
        await expect(teamGameService.update(webContents, "u", "b")).rejects.toMatchObject({ reason: "dev_mode_only" });

        settings.devMode = true;
        gameRunning.current = true;
        await expect(teamGameService.update(webContents, "u", "b")).rejects.toMatchObject({ reason: "game_running" });

        gameRunning.current = false;
        updateTeamGame.mockReturnValueOnce(new Promise(() => {}));
        void teamGameService.update(webContents, "u", "b");
        await expect(teamGameService.update(webContents, "u", "b")).rejects.toMatchObject({ reason: "busy" });
    });
});
