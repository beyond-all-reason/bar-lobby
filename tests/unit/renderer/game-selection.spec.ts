// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { GameVersion } from "@main/content/game/game-version";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getInstalledVersions, infos } = vi.hoisted(() => ({
    getInstalledVersions: vi.fn(),
    infos: { installDefaults: undefined as { engine?: string; game?: string } | undefined },
}));

vi.mock("@renderer/store/infos.store", () => ({ infosStore: infos }));
vi.stubGlobal("window", Object.assign(window, { game: { getInstalledVersions } }));

import { refreshGame, selectGameVersion } from "@renderer/logic/game";
import { gameStore } from "@renderer/store/game.store";

const FIRST = "Beyond All Reason test-1-abc";
const LAST = "Beyond All Reason test-2-def";

function installed(...versions: string[]) {
    getInstalledVersions.mockResolvedValue(versions.map((gameVersion) => ({ gameVersion, luaOptionSections: [] }) as unknown as GameVersion));
}

describe("game version selection", () => {
    beforeEach(() => {
        infos.installDefaults = undefined;
    });

    it("selects the last installed version when the install names no default", async () => {
        installed(FIRST, LAST);

        await refreshGame();

        expect(gameStore.selectedGameVersion?.gameVersion).toBe(LAST);
    });

    it("selects the install's default game", async () => {
        infos.installDefaults = { game: FIRST };
        installed(FIRST, LAST);

        await refreshGame();

        expect(gameStore.selectedGameVersion?.gameVersion).toBe(FIRST);
    });

    it("falls back to the last installed version when the install's default game is not installed", async () => {
        infos.installDefaults = { game: "Beyond All Reason test-3-ghi" };
        installed(FIRST, LAST);

        await refreshGame();

        expect(gameStore.selectedGameVersion?.gameVersion).toBe(LAST);
    });

    it("keeps the last entry when duplicate gameVersion ids are returned", async () => {
        infos.installDefaults = { game: FIRST };
        const older = { gameVersion: FIRST, luaOptionSections: [], gameMod: "older" } as unknown as GameVersion;
        const newer = { gameVersion: FIRST, luaOptionSections: [], gameMod: "newer" } as unknown as GameVersion;
        getInstalledVersions.mockResolvedValue([older, newer]);

        await refreshGame();

        expect(gameStore.selectedGameVersion).toStrictEqual(newer);
    });

    it("selects a version by name or GameVersion object", async () => {
        installed(FIRST, LAST);
        await refreshGame();

        selectGameVersion(FIRST);
        expect(gameStore.selectedGameVersion?.gameVersion).toBe(FIRST);

        const lastObj = gameStore.availableGameVersions.get(LAST);
        selectGameVersion(lastObj);
        expect(gameStore.selectedGameVersion).toBe(lastObj);
    });
});
