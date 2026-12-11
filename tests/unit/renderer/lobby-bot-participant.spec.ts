// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LobbyBotParticipant from "@renderer/components/lobbies/LobbyBotParticipant.vue";
import type { LobbyBot } from "@renderer/components/lobbies/lobby.types";

const stubs = vi.hoisted(() => ({
    requestUpdateBot: vi.fn(),
    profileOption: { key: "profile", name: "Difficulty profile", type: "list", default: "hard", options: [{ key: "dev", name: "Testing AI", type: "list" }] },
}));

vi.mock("@renderer/i18n", () => ({ useTypedI18n: () => ({ t: (key: string) => key }) }));
vi.mock("@renderer/store/lobby.store", () => ({ lobby: { requestUpdateBot: stubs.requestUpdateBot, requestRemoveBot: vi.fn() } }));
vi.mock("@renderer/store/db", () => ({ db: { users: { get: vi.fn().mockResolvedValue(undefined) } } }));
vi.mock("@renderer/store/engine.store", () => ({
    enginesStore: {
        selectedEngineVersion: {
            ais: [{ name: "BARbarIAn", shortName: "BARb", options: [{ key: "general", name: "General", type: "section", options: [stubs.profileOption] }] }],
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

function render(bot: Partial<LobbyBot> = {}) {
    return mount(LobbyBotParticipant, {
        props: {
            // The server's display name need not match the AI's name; options are found by short name.
            bot: { id: "b1", hostUserId: "2", allyTeam: "0", team: "0", player: "0", name: "My bot", shortName: "BARb", options: {}, ...bot },
            teamId: "0",
            hostId: "2",
            botId: "b1",
        },
        global: {
            stubs: { TeamParticipant: { template: "<div><slot /></div>" }, ContextMenu: true, LuaOptionsModal: true, Icon: true, Select: SelectStub },
        },
    });
}

describe("LobbyBotParticipant difficulty", () => {
    beforeEach(() => {
        stubs.requestUpdateBot.mockReset();
    });

    it("shows the server's profile, or the default when none is set", () => {
        expect(render().findComponent(SelectStub).props("modelValue")).toBe("hard");
        expect(
            render({ options: { profile: "easy" } })
                .findComponent(SelectStub)
                .props("modelValue")
        ).toBe("easy");
    });

    it("sends a changed profile, and null to go back to the default", async () => {
        const wrapper = render({ options: { profile: "easy" } });
        const select = wrapper.findComponent(SelectStub);

        await select.vm.$emit("update:modelValue", "medium");
        await select.vm.$emit("update:modelValue", "hard");
        await select.vm.$emit("update:modelValue", "easy");

        expect(stubs.requestUpdateBot.mock.calls.map(([data]) => data)).toEqual([
            { id: "b1", options: { profile: "medium" } },
            { id: "b1", options: { profile: null } },
        ]);
    });

    it("shows no difficulty control for an AI without a profile option", () => {
        expect(render({ shortName: "NullAI" }).findComponent(SelectStub).exists()).toBe(false);
    });
});
