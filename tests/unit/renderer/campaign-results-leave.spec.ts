// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The way from the results to the main menu and back to the campaign. The real flow, address and singleplayer logic
// are used together, as each has a say in where the player ends up; main and the scene are stood in for.

import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import type { Router } from "vue-router";
import { applyResult } from "@shared/content/campaign-progress";
import type { ReportedResult, SingleplayerSave } from "@shared/content/save";
import type { SingleplayerCampaign, SingleplayerContent } from "@shared/content/singleplayer";
import { sampleCampaign } from "./sample-campaign";

const api = vi.hoisted(() => ({ recordResult: vi.fn() }));
vi.mock("@renderer/api/singleplayer", () => ({ singleplayerApi: api }));
vi.mock("@renderer/logic/scene", () => ({ LANDING: "landing", setContentPictures: () => undefined }));

const { campaignFlow, campaignFlowLogic, campaignUnderWay } = await import("@renderer/logic/campaign-flow");
const { CAMPAIGN_PATH, useCampaignRoute } = await import("@renderer/composables/useCampaignRoute");
const { singleplayerActions } = await import("@renderer/store/singleplayer.store");
const { default: ResultsScreen } = await import("@renderer/components/campaign/ResultsScreen.vue");

const CampaignStage = defineComponent({
    setup:
        (_, { slots }) =>
        () =>
            h("div", slots.default?.()),
});
// The campaign's view as far as these tests need it, kept alive whatever page is on, as in the client.
const View = defineComponent({
    setup() {
        useCampaignRoute();
        return () => (campaignFlow.step === "results" ? h(ResultsScreen) : h("div"));
    },
});

const campaign: SingleplayerCampaign = sampleCampaign();
let router: Router;
let view: ReturnType<typeof mount> | undefined;

const button = (words: string) => view!.findAll("button").find((found) => found.text() === words)!;
const path = () => router.currentRoute.value.path;

describe("Main menu on the results of a won mission", () => {
    beforeEach(async () => {
        let save: SingleplayerSave = { formatVersion: 1, item: { kind: "campaign", source: campaign.source, rootId: campaign.rootId, id: campaign.id }, plays: {}, recent: [] };
        api.recordResult.mockReset();
        api.recordResult.mockImplementation(async (_kind, _ref, result: ReportedResult) => {
            save = { ...save, ...applyResult(campaign.config, save, result) };
            return { status: "success", data: structuredClone(save) };
        });
        singleplayerActions.clear();
        singleplayerActions.loaded({ campaigns: [campaign], scenarios: [], tutorials: [], problems: [] } as SingleplayerContent);
        singleplayerActions.savesLoaded({ saves: [], unusable: [] });
        Object.assign(campaignFlow, { step: "select", campaign: undefined, tutorial: undefined, missionId: undefined, outcome: undefined, missionTimeMs: undefined, unsaved: undefined });

        const Page = defineComponent({ render: () => h("div") });
        router = createRouter({ history: createMemoryHistory(), routes: [CAMPAIGN_PATH, "/play/menu"].map((path) => ({ path, component: Page })) });
        await router.push(CAMPAIGN_PATH);
        view = mount(View, { global: { plugins: [router], stubs: { CampaignStage } } });
        campaignFlowLogic.openMission(campaign, "mission01");
        await flushPromises();
    });

    afterEach(() => {
        view?.unmount();
        view = undefined;
    });

    async function winAndLeave() {
        await campaignFlowLogic.finish("victory");
        campaignFlowLogic.results();
        await flushPromises();
        await button("Main menu").trigger("click");
        await flushPromises();
    }

    it("leads to the main menu, and the campaign then opens on campaign select", async () => {
        await winAndLeave();
        expect(path()).toBe("/play/menu");

        await router.push(CAMPAIGN_PATH);
        await flushPromises();

        expect(path()).toBe(CAMPAIGN_PATH);
        expect(campaignFlow).toMatchObject({ step: "select", outcome: undefined });
    });

    it("leads to the main menu, where the campaign can be continued on its next mission", async () => {
        await winAndLeave();

        campaignFlowLogic.open(campaignUnderWay.value!);
        await router.push(CAMPAIGN_PATH);
        await flushPromises();

        expect(campaignFlow.step).toBe("overview");
        expect(campaignFlow.missionId).not.toBe("mission01");
    });

    it("keeps a result that couldn't be saved, which can still be saved on coming back", async () => {
        const record = api.recordResult.getMockImplementation()!;
        api.recordResult.mockResolvedValue({ status: "failed", reason: "save_unusable" });
        await winAndLeave();
        expect(path()).toBe("/play/menu");

        api.recordResult.mockImplementation(record);
        await router.push(CAMPAIGN_PATH);
        await flushPromises();
        expect(campaignFlow.step).toBe("results");
        await button("Try saving again").trigger("click");
        await flushPromises();

        expect(campaignFlow.unsaved).toBeUndefined();
        expect(button("Next mission").exists()).toBe(true);
    });

    it("puts an unsaved result away once the campaign is continued instead", async () => {
        api.recordResult.mockResolvedValue({ status: "failed", reason: "save_failed" });
        await winAndLeave();

        campaignFlowLogic.open(campaign);

        expect(campaignFlow).toMatchObject({ step: "overview", outcome: undefined, unsaved: undefined });
    });
});
