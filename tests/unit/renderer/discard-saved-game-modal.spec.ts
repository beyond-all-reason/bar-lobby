// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The question asked before a mission is started over a saved game: when it is up, what its answers do, and that it
// does not outlast the place in the flow it was asked from.

import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick } from "vue";
import type { SingleplayerCampaign, SingleplayerContent } from "@shared/content/singleplayer";

vi.mock("@renderer/api/singleplayer", () => ({ singleplayerApi: { launch: async () => ({ status: "success" }) } }));
vi.mock("@renderer/logic/scene", () => ({ LANDING: "landing", setContentPictures: () => undefined }));

const { campaignFlow, campaignFlowLogic } = await import("@renderer/logic/campaign-flow");
const { singleplayerActions } = await import("@renderer/store/singleplayer.store");
const { default: DiscardSavedGameModal } = await import("@renderer/components/campaign/DiscardSavedGameModal.vue");

const campaign = {
    kind: "campaign",
    source: "official",
    rootId: "official",
    id: "line",
    language: {},
    config: { missions: { m1: {}, m2: {} }, startMission: ["m1"], finalMission: ["m2"] },
    missions: ["m1", "m2"].map((id) => ({ id, language: {}, manifest: { titleKey: "t", descriptionKey: "d" } })),
} as unknown as SingleplayerCampaign;

const Modal = defineComponent({
    name: "ModalStandIn",
    props: { modelValue: Boolean },
    emits: ["update:modelValue"],
    setup:
        (props, { slots }) =>
        () =>
            props.modelValue ? h("div", { class: "modal" }, slots.default?.()) : null,
});
const Button = defineComponent({
    setup:
        (_, { slots }) =>
        () =>
            h("button", slots.default?.()),
});

let wrapper: ReturnType<typeof mount>;
const isUp = () => wrapper.find(".modal").exists();

describe("the question before a saved game is discarded", () => {
    beforeEach(async () => {
        singleplayerActions.clear();
        singleplayerActions.loaded({ campaigns: [campaign], scenarios: [], tutorials: [], problems: [] } as unknown as SingleplayerContent);
        singleplayerActions.suspendedLoaded([{ item: { kind: "campaign", source: "official", rootId: "official", id: "line" }, missionId: "m2", savedAt: "2026-12-17T10:00:00.000Z" }]);
        campaignFlowLogic.open(campaign);
        wrapper = mount(DiscardSavedGameModal, { global: { stubs: { Modal, Button } } });
        expect(isUp()).toBe(false);
        campaignFlowLogic.start();
        await nextTick();
        expect(isUp()).toBe(true);
    });

    afterEach(() => wrapper.unmount());

    it("starts the mission when the player plays from the beginning", async () => {
        await wrapper.findAll("button")[0].trigger("click");

        expect(isUp()).toBe(false);
        expect(campaignFlow.step).toBe("start");
    });

    it("leaves the flow where it is when the player cancels or closes it", async () => {
        await wrapper.findAll("button")[1].trigger("click");
        expect(isUp()).toBe(false);

        campaignFlowLogic.start();
        await nextTick();
        wrapper.findComponent(Modal).vm.$emit("update:modelValue", false);
        await nextTick();
        expect(isUp()).toBe(false);
        expect(campaignFlow.step).toBe("overview");
    });

    it("is dropped when the flow moves elsewhere", async () => {
        campaignFlowLogic.toSelect();
        await nextTick();
        campaignFlowLogic.open(campaign);
        await nextTick();

        expect(isUp()).toBe(false);
    });
});
