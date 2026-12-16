// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import BotParticipant from "@renderer/components/battle/BotParticipant.vue";
import type { Bot } from "@main/game/battle/battle-types";
import { Faction } from "@shared/battle-types";

const stubs = vi.hoisted(() => ({
    updateBotFaction: vi.fn(),
    updateBotOptions: vi.fn(),
    profileOption: { key: "profile", name: "Difficulty profile", type: "list", default: "hard", options: [{ key: "dev", name: "Testing AI", type: "list" }] },
}));

vi.mock("@renderer/i18n", () => ({ useTypedI18n: () => ({ t: (key: string) => key }) }));
vi.mock("@renderer/store/battle.store", () => ({
    battleActions: { duplicateBot: vi.fn(), removeBot: vi.fn(), updateBotFaction: stubs.updateBotFaction, updateBotOptions: stubs.updateBotOptions },
}));
vi.mock("@renderer/store/engine.store", () => ({
    enginesStore: {
        selectedEngineVersion: {
            ais: [
                { name: "BARbarIAn", shortName: "BARb", options: [{ key: "general", name: "General", type: "section", options: [stubs.profileOption] }] },
                { name: "NullAI", shortName: "NullAI", options: [] },
            ],
        },
    },
}));
vi.mock("@renderer/store/game.store", () => ({ gameStore: { selectedGameVersion: { ais: [] } } }));

const SelectStub = {
    name: "Select",
    props: ["modelValue", "options"],
    emits: ["update:modelValue"],
    template: "<div />",
};

function render(bot: Partial<Bot> = {}) {
    return mount(BotParticipant, {
        props: {
            bot: { id: "1", host: "2", name: "BARbarIAn", aiShortName: "BARb", faction: Faction.Armada, aiOptions: {}, ...bot },
            teamId: "0",
        },
        global: {
            stubs: { TeamParticipant: { template: "<div><slot /></div>" }, ContextMenu: true, LuaOptionsModal: true, Icon: true, Select: SelectStub },
        },
    });
}

const select = (wrapper: ReturnType<typeof render>, name: string) => wrapper.findAllComponents(SelectStub).find((c) => c.attributes("data-test") === name);

describe("BotParticipant inline controls", () => {
    beforeEach(() => {
        stubs.updateBotFaction.mockReset();
        stubs.updateBotOptions.mockReset();
    });

    it("lists BARb's game-side profiles by translation key, then the engine's own profiles", () => {
        const difficulty = select(render(), "bot-difficulty")!;

        expect(difficulty.props("modelValue")).toBe("hard");
        expect(difficulty.props("options")).toEqual([
            { key: "hard_aggressive", name: "lobby.components.battle.botParticipant.profiles.hard_aggressive" },
            { key: "hard", name: "lobby.components.battle.botParticipant.profiles.hard" },
            { key: "medium", name: "lobby.components.battle.botParticipant.profiles.medium" },
            { key: "easy", name: "lobby.components.battle.botParticipant.profiles.easy" },
            { key: "dev", name: "Testing AI" },
        ]);
    });

    it("sets the faction", async () => {
        await select(render(), "bot-faction")!.vm.$emit("update:modelValue", Faction.Cortex);

        expect(stubs.updateBotFaction).toHaveBeenCalledWith(expect.objectContaining({ id: "1" }), Faction.Cortex);
    });

    it("stores a non-default profile and drops the default one", async () => {
        const wrapper = render({ aiOptions: { profile: "easy", cheating: true } });

        await select(wrapper, "bot-difficulty")!.vm.$emit("update:modelValue", "medium");
        await select(wrapper, "bot-difficulty")!.vm.$emit("update:modelValue", "hard");

        expect(stubs.updateBotOptions.mock.calls.map(([, options]) => options)).toEqual([{ profile: "medium", cheating: true }, { cheating: true }]);
    });

    it("hides the difficulty control for an AI without a profile option", () => {
        const wrapper = render({ name: "NullAI", aiShortName: "NullAI" });

        expect(select(wrapper, "bot-faction")).toBeDefined();
        expect(select(wrapper, "bot-difficulty")).toBeUndefined();
    });

    it("shows no inline controls for a Raptors bot", () => {
        expect(render({ name: "RaptorsAI", aiShortName: "RaptorsAI", faction: undefined }).findAllComponents(SelectStub)).toHaveLength(0);
    });
});
