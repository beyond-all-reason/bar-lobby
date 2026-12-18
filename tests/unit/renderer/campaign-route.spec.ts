// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import type { Router } from "vue-router";
import type { SingleplayerCampaign, SingleplayerContent } from "@shared/content/singleplayer";

// The flow's own neighbours are not what is tested: the scene it places, and the saves it reads progress from.
vi.mock("@renderer/logic/scene", () => ({ LANDING: "landing", setContentPictures: () => undefined }));
vi.mock("@renderer/logic/singleplayer", () => ({
    singleplayerLogic: {
        campaignState: () => ({ available: ["m1", "m2"], completed: [], finished: false, removed: [] }),
        campaignCompleted: () => false,
        tutorialsOf: () => [],
        suspendedOf: () => undefined,
        startCampaign: async () => undefined,
        launch: async () => undefined,
        continueMission: async () => undefined,
        onMissionEnded: () => () => undefined,
    },
}));

const { campaignFlow, campaignFlowLogic } = await import("@renderer/logic/campaign-flow");
const { CAMPAIGN_PATH, useCampaignRoute } = await import("@renderer/composables/useCampaignRoute");
const { singleplayerActions } = await import("@renderer/store/singleplayer.store");

const campaign = {
    kind: "campaign",
    source: "official",
    rootId: "official",
    id: "line",
    language: {},
    config: {},
    missions: ["m1", "m2"].map((id) => ({ id, language: {}, manifest: { titleKey: "t", descriptionKey: "d" } })),
} as unknown as SingleplayerCampaign;
const content = { campaigns: [campaign], scenarios: [], tutorials: [], problems: [] } as unknown as SingleplayerContent;

const Campaign = defineComponent({
    setup() {
        useCampaignRoute();
        return () => h("div");
    },
});
const Elsewhere = defineComponent({ render: () => h("div") });

let router: Router;
let shown: ReturnType<typeof mount> | undefined;
// The campaign's view is kept alive in the client: once shown it stays, whatever route is on.
async function showCampaign() {
    shown = mount(Campaign, { global: { plugins: [router] } });
    await flushPromises();
}

describe("the campaign flow in the address", () => {
    beforeEach(async () => {
        singleplayerActions.clear();
        singleplayerActions.loaded(content);
        Object.assign(campaignFlow, { step: "select", campaign: undefined, tutorial: undefined, missionId: undefined, outcome: undefined });
        router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: CAMPAIGN_PATH, component: Elsewhere },
                { path: "/play/menu", component: Elsewhere },
            ],
        });
        await router.push("/play/menu");
    });

    afterEach(() => {
        shown?.unmount();
        shown = undefined;
    });

    it("writes each step of the flow to the address", async () => {
        await router.push(CAMPAIGN_PATH);
        await showCampaign();
        expect(router.currentRoute.value.fullPath).toBe("/play/campaign");

        campaignFlowLogic.open(campaign);
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({ campaign: "line", mission: "m1", step: "overview" });

        campaignFlowLogic.showMission("m2");
        await flushPromises();
        campaignFlowLogic.briefing();
        await flushPromises();
        expect(router.currentRoute.value.query).toEqual({ campaign: "line", mission: "m2", step: "briefing" });

        campaignFlowLogic.toSelect();
        await flushPromises();
        expect(router.currentRoute.value.fullPath).toBe("/play/campaign");
    });

    it("takes the flow's place from an address gone to", async () => {
        await router.push(CAMPAIGN_PATH);
        await showCampaign();

        await router.push({ path: CAMPAIGN_PATH, query: { campaign: "line", mission: "m2", step: "briefing" } });
        await flushPromises();

        expect(campaignFlow.step).toBe("briefing");
        expect(campaignFlow.campaign).toEqual({ source: "official", rootId: "official", id: "line" });
        expect(campaignFlow.missionId).toBe("m2");
    });

    it("goes back a step with the address", async () => {
        await router.push(CAMPAIGN_PATH);
        await showCampaign();
        campaignFlowLogic.open(campaign);
        await flushPromises();
        campaignFlowLogic.briefing();
        await flushPromises();

        router.back();
        await flushPromises();
        await flushPromises();

        expect(campaignFlow.step).toBe("overview");
    });

    it("keeps the flow's place when the bare route is arrived at from elsewhere", async () => {
        await router.push(CAMPAIGN_PATH);
        await showCampaign();
        campaignFlowLogic.open(campaign);
        await flushPromises();
        await router.push("/play/menu");

        await router.push(CAMPAIGN_PATH);
        await flushPromises();

        expect(campaignFlow.step).toBe("overview");
        expect(router.currentRoute.value.query).toEqual({ campaign: "line", mission: "m1", step: "overview" });
    });

    it("gives the mission overview for an address that asks for results with none to show", async () => {
        await router.push(CAMPAIGN_PATH);
        await showCampaign();

        await router.push({ path: CAMPAIGN_PATH, query: { campaign: "line", mission: "m1", step: "results" } });
        await flushPromises();

        expect(campaignFlow.step).toBe("overview");
        expect(router.currentRoute.value.query.step).toBe("overview");
    });

    describe("with the address of a mission being started", () => {
        const start = { path: CAMPAIGN_PATH, query: { campaign: "line", mission: "m1", step: "start" } };

        // The player starts the mission, then leaves the campaign for another page while the game runs.
        async function startAndLeave() {
            await router.push(CAMPAIGN_PATH);
            await showCampaign();
            campaignFlowLogic.open(campaign);
            await flushPromises();
            campaignFlowLogic.start();
            await flushPromises();
            expect(router.currentRoute.value.query).toEqual(start.query);
            await router.push("/play/menu");
        }

        it("does not start it again once its game was left unfinished", async () => {
            await startAndLeave();
            campaignFlowLogic.gameClosed("m1");

            await router.push(start);
            await flushPromises();

            expect(campaignFlow.step).toBe("overview");
            expect(router.currentRoute.value.query).toEqual({ campaign: "line", mission: "m1", step: "overview" });
        });

        it("shows the debrief of a game won meanwhile", async () => {
            await startAndLeave();
            campaignFlowLogic.gameClosed("m1", { outcome: "victory" });

            await router.push(start);
            await flushPromises();

            expect(campaignFlow).toMatchObject({ step: "debrief", outcome: "victory", missionId: "m1" });
            expect(router.currentRoute.value.query).toEqual({ campaign: "line", mission: "m1", step: "debrief" });
        });

        it("shows the debrief of a game won meanwhile that was continued from its overview", async () => {
            await router.push(CAMPAIGN_PATH);
            await showCampaign();
            campaignFlowLogic.open(campaign);
            await flushPromises();
            campaignFlowLogic.continueMission();
            await flushPromises();
            const remembered = router.currentRoute.value.fullPath;
            await router.push("/play/menu");
            campaignFlowLogic.gameClosed("m1", { outcome: "victory" });

            await router.push(remembered);
            await flushPromises();

            expect(campaignFlow).toMatchObject({ step: "debrief", outcome: "victory", missionId: "m1" });
        });

        it("stays at the start while the game still runs", async () => {
            await startAndLeave();

            await router.push(start);
            await flushPromises();

            expect(campaignFlow.step).toBe("start");
        });

        it("gives the overview of a mission the flow is not on", async () => {
            await router.push(CAMPAIGN_PATH);
            await showCampaign();

            await router.push(start);
            await flushPromises();
            expect(campaignFlow).toMatchObject({ step: "overview", missionId: "m1" });

            await router.push({ path: CAMPAIGN_PATH, query: { ...start.query, mission: "m2" } });
            await flushPromises();
            expect(campaignFlow).toMatchObject({ step: "overview", missionId: "m2" });
        });

        it("gives a tutorial's planet screen", async () => {
            singleplayerActions.loaded({ ...content, tutorials: [{ kind: "tutorial", source: "official", rootId: "basics", id: "t1" }] } as unknown as SingleplayerContent);
            await router.push(CAMPAIGN_PATH);
            await showCampaign();

            await router.push({ path: CAMPAIGN_PATH, query: { tutorial: "basics", mission: "t1", step: "start" } });
            await flushPromises();

            expect(campaignFlow.step).toBe("hub");
        });
    });

    it("goes to campaign select for an address naming a campaign the install does not have", async () => {
        await router.push(CAMPAIGN_PATH);
        await showCampaign();

        await router.push({ path: CAMPAIGN_PATH, query: { campaign: "gone", mission: "m1", step: "overview" } });
        await flushPromises();

        expect(campaignFlow.step).toBe("select");
        expect(router.currentRoute.value.fullPath).toBe("/play/campaign");
    });
});
