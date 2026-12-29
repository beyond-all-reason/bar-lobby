// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from "vitest";

const { api, gameStore, refreshGame, selectGameVersion } = vi.hoisted(() => {
    const gameStore = { selectedGameVersion: undefined as { gameVersion: string } | undefined, availableGameVersions: new Map<string, { gameVersion: string }>() };
    return {
        api: { getStatus: vi.fn(), update: vi.fn(), onProgress: vi.fn(() => () => {}) },
        gameStore,
        // Like the real refresh: lists the games again and picks the default.
        refreshGame: vi.fn(async () => {
            for (const name of ["BAR-team.sdd", "Other.sdd"]) gameStore.availableGameVersions.set(name, { gameVersion: name });
            gameStore.selectedGameVersion = gameStore.availableGameVersions.get("BAR-team.sdd");
        }),
        selectGameVersion: vi.fn((version?: { gameVersion: string }) => {
            gameStore.selectedGameVersion = version;
        }),
    };
});
vi.mock("@renderer/api/team-game", () => ({ teamGameApi: api }));
vi.mock("@renderer/store/game.store", () => ({ gameStore }));
vi.mock("@renderer/logic/game", () => ({ refreshGame, selectGameVersion }));

const { teamGameLogic } = await import("@renderer/logic/team-game");
const { teamGameStore } = await import("@renderer/store/team-game.store");

describe("teamGameLogic.update", () => {
    it("keeps the game the player had selected", async () => {
        gameStore.availableGameVersions.set("Other.sdd", { gameVersion: "Other.sdd" });
        gameStore.selectedGameVersion = gameStore.availableGameVersions.get("Other.sdd");
        api.update.mockResolvedValue({ status: "success", data: { status: { present: true } } });

        await teamGameLogic.update();

        expect(gameStore.selectedGameVersion?.gameVersion).toBe("Other.sdd");
        expect(teamGameStore.updating).toBe(false);
    });

    it("keeps the selected game when the refresh fails", async () => {
        const other = { gameVersion: "Other.sdd" };
        gameStore.selectedGameVersion = other;
        api.update.mockResolvedValue({ status: "success", data: { status: { present: true } } });
        refreshGame.mockImplementationOnce(async () => {
            gameStore.availableGameVersions.clear();
            gameStore.selectedGameVersion = undefined;
            throw new Error("refresh failed");
        });
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

        await teamGameLogic.update();

        expect(gameStore.selectedGameVersion).toBe(other);
        consoleError.mockRestore();
    });

    it("keeps the reason and details of a failure", async () => {
        api.update.mockResolvedValue({ status: "failed", reason: "git_failed", details: "Repository not found" });

        await teamGameLogic.update();

        expect(teamGameStore.failure).toEqual({ reason: "git_failed", details: "Repository not found" });
    });
});
