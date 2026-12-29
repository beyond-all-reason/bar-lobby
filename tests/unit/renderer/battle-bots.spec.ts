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
vi.mock("@renderer/api/notifications", () => ({ notificationsApi: { alert: vi.fn() } }));

import { battleActions, battleStore } from "@renderer/store/battle.store";

const ai = (shortName: string) => ({ name: shortName, shortName, description: "" });

describe("battle bot actions", () => {
    beforeEach(() => {
        battleStore.me = { id: "host" } as Player;
        battleStore.teams = [{ participants: [] }, { participants: [] }];
    });

    it("gives a new regular bot the Armada faction", () => {
        battleActions.addBot(ai("BARb"), "0");

        expect((battleStore.teams[0].participants[0] as Bot).faction).toBe(Faction.Armada);
    });

    it("leaves the faction of a Raptors bot unset", () => {
        battleActions.addBot(ai(RAPTORS_AI), "0");

        expect((battleStore.teams[0].participants[0] as Bot).faction).toBeUndefined();
    });

    it("updates the faction of a bot on a later team", () => {
        battleActions.addBot(ai("BARb"), "1");
        const bot = battleStore.teams[1].participants[0] as Bot;

        battleActions.updateBotFaction({ ...bot }, Faction.Cortex);

        expect(bot.faction).toBe(Faction.Cortex);
    });
});
