// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";

const { settings, gameBusy, updateTeamGame, rescanLocalGames, launch, readStatus, readEngine } = vi.hoisted(() => ({
    settings: { devMode: true, teamGameRepository: " https://github.com/example/game.git ", teamGameBranch: "team-release" },
    gameBusy: { current: false },
    updateTeamGame: vi.fn(),
    rescanLocalGames: vi.fn(),
    launch: vi.fn(),
    readStatus: vi.fn(),
    readEngine: vi.fn(),
}));

vi.mock("@main/services/settings.service", () => ({ settingsService: { getSettings: () => settings } }));
vi.mock("@main/game/game", () => ({ gameAPI: { isBusy: () => gameBusy.current, launch, startScriptName: "script.txt" } }));
vi.mock("@main/config/app", () => ({ WRITE_DATA_PATH: "/state/data" }));
vi.mock("@main/content/content-api", () => ({ contentAPI: { rescanLocalGames } }));
vi.mock("@main/typed-ipc", () => ({ ipcMain: { handle: vi.fn() } }));
vi.mock("@main/utils/logger", () => ({ logger: () => ({ error: vi.fn() }) }));
vi.mock("@main/team-game/team-game", () => ({
    updateTeamGame,
    readStatus,
    readEngine,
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
import { DEFAULT_TEAM_GAME_REPOSITORY, TEAM_GAME_FOLDER } from "@shared/team-game";

const webContents = { send: vi.fn() } as unknown as BarIpcWebContents;
const result = { status: { present: true } };

beforeEach(() => {
    settings.devMode = true;
    gameBusy.current = false;
    updateTeamGame.mockReset().mockResolvedValue(result);
    rescanLocalGames.mockReset();
    launch.mockReset().mockResolvedValue(undefined);
    readStatus.mockReset().mockResolvedValue({ present: true });
    readEngine.mockReset().mockResolvedValue("2026.11.01");
});

describe("teamGameService.update", () => {
    it("updates from the saved repository and branch, then rescans the local games", async () => {
        expect(await teamGameService.update(webContents)).toBe(result);
        expect(updateTeamGame).toHaveBeenCalledWith("https://github.com/example/game.git", "team-release", expect.any(Function));
        expect(rescanLocalGames).toHaveBeenCalledOnce();
    });

    it("reports the update even when the rescan after it fails", async () => {
        rescanLocalGames.mockRejectedValue(new Error("readdir failed"));
        expect(await teamGameService.update(webContents)).toBe(result);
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

describe("teamGameService.launchEditor", () => {
    it("starts the team game on its own engine with the editor's script", async () => {
        await teamGameService.launchEditor("mission");
        expect(launch).toHaveBeenCalledWith(
            expect.objectContaining({ engineVersion: "2026.11.01", gameVersion: TEAM_GAME_FOLDER, launchArg: expect.stringContaining("script.txt"), script: expect.stringContaining("me_editor=1;") })
        );
    });

    it("refuses without the team game, its engine, or while a game runs", async () => {
        readStatus.mockResolvedValueOnce({ present: false });
        await expect(teamGameService.launchEditor("map")).rejects.toMatchObject({ reason: "not_installed" });

        readEngine.mockResolvedValueOnce(undefined);
        await expect(teamGameService.launchEditor("map")).rejects.toMatchObject({ reason: "launch_failed" });

        gameBusy.current = true;
        await expect(teamGameService.launchEditor("map")).rejects.toMatchObject({ reason: "game_running" });
        expect(launch).not.toHaveBeenCalled();
    });

    it("reports a launch the game refused", async () => {
        launch.mockRejectedValueOnce(new Error("A game is already running"));
        await expect(teamGameService.launchEditor("map")).rejects.toMatchObject({ reason: "launch_failed", message: "A game is already running" });
    });
});
