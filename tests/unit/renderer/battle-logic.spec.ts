// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import type { EngineVersion } from "@main/content/engine/engine-version";
import type { GameVersion } from "@main/content/game/game-version";
import type { MapData } from "@main/content/maps/map-data";
import { type Bot, GameModeID } from "@main/game/battle/battle-types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

const { startBattleMock, getRandomMapMock, botOptionsNotApplied, battleContentRequired, setBattleRoomState, clearBattleTeam, enginesStoreMock, gameStoreMock, meMock } = vi.hoisted(() => ({
    startBattleMock: vi.fn(),
    getRandomMapMock: vi.fn(),
    botOptionsNotApplied: vi.fn(),
    battleContentRequired: vi.fn(),
    setBattleRoomState: vi.fn(),
    clearBattleTeam: vi.fn(),
    enginesStoreMock: { current: undefined as { selectedEngineVersion?: EngineVersion } | undefined },
    gameStoreMock: { current: undefined as { selectedGameVersion?: GameVersion } | undefined },
    meMock: { current: undefined as { userId: string; username: string; battleRoomState: Record<string, unknown> } | undefined },
}));

vi.mock("@renderer/logic/game", () => ({ startBattle: startBattleMock }));
vi.mock("@renderer/logic/maps", () => ({ getRandomMap: getRandomMapMock }));
vi.mock("@renderer/logic/ui", () => ({
    ui: {
        botOptionsNotApplied,
        battleContentRequired,
    },
}));
vi.mock("@renderer/store/engine.store", async () => {
    const { reactive: vueReactive } = await import("vue");
    enginesStoreMock.current = vueReactive({ selectedEngineVersion: undefined as EngineVersion | undefined });
    return { enginesStore: enginesStoreMock.current };
});
vi.mock("@renderer/store/game.store", async () => {
    const { reactive: vueReactive } = await import("vue");
    gameStoreMock.current = vueReactive({ selectedGameVersion: undefined as GameVersion | undefined });
    return { gameStore: gameStoreMock.current };
});
vi.mock("@renderer/store/me.store", async () => {
    const { reactive: vueReactive } = await import("vue");
    meMock.current = vueReactive({ userId: "1", username: "Player", battleRoomState: {} });
    return {
        me: meMock.current,
        meActions: { setBattleRoomState, clearBattleTeam },
    };
});

async function loadFreshBattle() {
    vi.resetModules();
    const [logic, store] = await Promise.all([import("@renderer/logic/battle"), import("@renderer/store/battle.store")]);
    return { ...logic, ...store };
}

describe("battle logic", () => {
    beforeEach(() => {
        startBattleMock.mockReset();
        getRandomMapMock.mockReset();
        botOptionsNotApplied.mockReset();
        battleContentRequired.mockReset();
        setBattleRoomState.mockReset();
        clearBattleTeam.mockReset();
        if (enginesStoreMock.current) enginesStoreMock.current.selectedEngineVersion = undefined;
        if (gameStoreMock.current) gameStoreMock.current.selectedGameVersion = undefined;
    });

    it("warns through ui when updating options for a bot that is no longer in the battle", async () => {
        const { battleLogic } = await loadFreshBattle();
        battleLogic.resetToDefaultBattle();

        battleLogic.updateBotOptions({ id: "missing", name: "BARb", aiShortName: "BARb", host: "0", aiOptions: {} } as Bot, { cheating: true });

        expect(botOptionsNotApplied).toHaveBeenCalledOnce();
    });

    it("alerts through ui when starting a battle without engine or game versions", async () => {
        const { battleLogic } = await loadFreshBattle();
        battleLogic.resetToDefaultBattle();

        await battleLogic.startBattle();

        expect(battleContentRequired).toHaveBeenCalledOnce();
        expect(startBattleMock).not.toHaveBeenCalled();
    });

    it("launches a battle with a detached metadata snapshot when engine and game are set", async () => {
        const { battleLogic } = await loadFreshBattle();
        const engine = { id: "2025.01.3" } as EngineVersion;
        const game = { gameVersion: "byar:test", luaOptionSections: [], ais: [] } as unknown as GameVersion;
        battleLogic.resetToDefaultBattle(engine, game);
        await nextTick();

        await battleLogic.startBattle();

        expect(battleContentRequired).not.toHaveBeenCalled();
        expect(startBattleMock).toHaveBeenCalledOnce();
        expect(startBattleMock.mock.calls[0][0]).toMatchObject({
            battleOptions: { engineVersion: "2025.01.3", gameVersion: "byar:test" },
        });
    });

    it("loads a random map and applies the chosen game mode", async () => {
        const { battleLogic, battleStore } = await loadFreshBattle();
        const engine = { id: "2025.01.3" } as EngineVersion;
        const game = { gameVersion: "byar:test", luaOptionSections: [], ais: [] } as unknown as GameVersion;
        const randomMap = { springName: "Quicksilver 1.2", playerCountMax: 8, startboxesSet: [] } as unknown as MapData;
        getRandomMapMock.mockResolvedValue(randomMap);
        battleLogic.resetToDefaultBattle(engine, game);

        await battleLogic.loadGameMode(GameModeID.FFA);

        expect(getRandomMapMock).toHaveBeenCalledOnce();
        expect(battleStore.battleOptions.map?.springName).toBe("Quicksilver 1.2");
        expect(battleStore.battleOptions.gameMode.id).toBe(GameModeID.FFA);
    });

    it("syncs engine, game, and me battle room state after initBattleLogic", async () => {
        const { initBattleLogic, battleStore } = await loadFreshBattle();
        initBattleLogic();
        await nextTick();
        await nextTick();

        expect(setBattleRoomState).toHaveBeenCalledWith({ isSpectator: false });
        expect(setBattleRoomState).toHaveBeenCalledWith({ teamId: 0 });

        enginesStoreMock.current!.selectedEngineVersion = { id: "2026.01.1" } as EngineVersion;
        gameStoreMock.current!.selectedGameVersion = { gameVersion: "byar:new", luaOptionSections: [], ais: [] } as unknown as GameVersion;
        await nextTick();

        expect(battleStore.battleOptions.engineVersion).toBe("2026.01.1");
        expect(battleStore.battleOptions.gameVersion).toBe("byar:new");

        // Re-calling initBattleLogic must not reset state or double-register watchers.
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        initBattleLogic();
        expect(warn).toHaveBeenCalledOnce();
        expect(battleStore.battleOptions.engineVersion).toBe("2026.01.1");
        warn.mockRestore();
    });
});
