// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";
import { reactive } from "vue";
import type { Bot, Player } from "@main/game/battle/battle-types";
import { Faction, RAPTORS_AI } from "@shared/battle-types";

vi.mock("@renderer/store/engine.store", () => ({ enginesStore: reactive({ selectedEngineVersion: undefined }) }));
vi.mock("@renderer/store/game.store", () => ({ gameStore: reactive({ selectedGameVersion: undefined }) }));
vi.mock("@renderer/logic/game", () => ({ startBattle: vi.fn() }));
vi.mock("@renderer/logic/maps", () => ({ getRandomMap: vi.fn() }));
vi.mock("@renderer/store/me.store", () => ({
    me: reactive({ userId: "1", username: "Player", battleRoomState: {} }),
    meActions: { setBattleRoomState: vi.fn(), clearBattleTeam: vi.fn() },
}));

import { battleLogic } from "@renderer/logic/battle";
import { battleActions, battleStore } from "@renderer/store/battle.store";

const ai = (shortName: string) => ({ name: shortName, shortName, description: "" });

describe("battle bot actions", () => {
    beforeEach(() => {
        battleActions.replaceBattle({
            title: "Battle",
            isOnline: false,
            battleOptions: battleStore.battleOptions,
            me: { id: "host" } as Player,
            teams: [{ participants: [] }, { participants: [] }],
            spectators: [],
            started: false,
        });
    });

    it("gives a new regular bot the Armada faction", () => {
        battleLogic.addBot(ai("BARb"), "0");

        expect((battleStore.teams[0].participants[0] as Bot).faction).toBe(Faction.Armada);
    });

    it("leaves the faction of a Raptors bot unset", () => {
        battleLogic.addBot(ai(RAPTORS_AI), "0");

        expect((battleStore.teams[0].participants[0] as Bot).faction).toBeUndefined();
    });

    it("updates the faction of a bot on a later team", () => {
        battleLogic.addBot(ai("BARb"), "1");
        const bot = battleStore.teams[1].participants[0] as Bot;

        battleLogic.updateBotFaction({ ...bot }, Faction.Cortex);

        expect(bot.faction).toBe(Faction.Cortex);
    });
});
