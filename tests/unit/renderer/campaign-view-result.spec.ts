// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The campaign's view hands the results screen what the game said of the mission, which today is the mission time.
// A result reported by hand in development has none, and must not show the time of a game played before it. The
// real flow and singleplayer logic are used; main, the scene and the address are stood in for.

import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { applyResult } from "@shared/content/campaign-progress";
import type { Info } from "@main/services/info.service";
import { editionFeatures } from "@shared/edition";
import type { MissionEnded } from "@shared/content/mission-result";
import { saveKey, type ReportedResult, type SingleplayerSave } from "@shared/content/save";
import type { SingleplayerCampaign, SingleplayerContent, SingleplayerItemRef, SingleplayerKind } from "@shared/content/singleplayer";
import { sampleCampaign } from "./sample-campaign";

const api = vi.hoisted(() => ({
    list: vi.fn(async () => new Promise(() => {})),
    getSaves: vi.fn(),
    startSave: vi.fn(async () => ({ status: "failed", reason: "save_failed" })),
    launch: vi.fn(async () => ({ status: "success", data: undefined })),
    recordResult: vi.fn(),
    onSaveChanged: vi.fn(),
    onSuspendedChanged: vi.fn(),
    onMissionEnded: vi.fn(),
}));
vi.mock("@renderer/api/singleplayer", () => ({ singleplayerApi: api }));
// The scene has always arrived where the flow places it, so each step's screen is drawn at once.
vi.mock("@renderer/logic/scene", () => ({
    LANDING: "landing",
    setContentPictures: () => undefined,
    scene: { to: undefined, phase: "arrived", travelling: false, mark: null },
    same: () => true,
    onSameBody: () => true,
    interfaceShown: () => true,
    show: () => undefined,
}));
vi.mock("@renderer/composables/useCampaignRoute", () => ({ useCampaignRoute: () => undefined }));
vi.stubGlobal(
    "ResizeObserver",
    class {
        observe() {}
        disconnect() {}
    }
);

const { campaignFlow, campaignFlowLogic } = await import("@renderer/logic/campaign-flow");
const { initSingleplayerLogic } = await import("@renderer/logic/singleplayer");
const { infosActions } = await import("@renderer/store/infos.store");
const { singleplayerActions } = await import("@renderer/store/singleplayer.store");
const { default: CampaignView } = await import("@renderer/views/play/campaign.vue");

let reportEnded!: (ended: MissionEnded) => Promise<void>;
api.onMissionEnded.mockImplementation((handler) => (reportEnded = handler));
initSingleplayerLogic();

const campaign: SingleplayerCampaign = sampleCampaign();
const item = { kind: "campaign", source: campaign.source, rootId: campaign.rootId, id: campaign.id } as const;

// Stands in for main, which applies each result under the campaign's rules and returns the save as written.
function fakeMain() {
    const disk = new Map<string, SingleplayerSave>();
    api.recordResult.mockReset();
    api.recordResult.mockImplementation(async (kind: SingleplayerKind, ref: SingleplayerItemRef, result: ReportedResult) => {
        const key = saveKey(kind, ref);
        const save = disk.get(key) ?? { formatVersion: 1, item: { kind, source: ref.source, rootId: ref.rootId, id: ref.id }, plays: {}, recent: [] };
        const updated = { ...save, ...applyResult(campaign.config, save, result) };
        disk.set(key, updated);
        return { status: "success", data: structuredClone(updated) };
    });
}

// Only the results are looked at: the screens before them are not what is tested.
const blank = defineComponent({ render: () => h("div") });
const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/:all(.*)", component: blank }] });
let view: ReturnType<typeof mount> | undefined;

function showView() {
    view = mount(CampaignView, {
        global: {
            plugins: [router],
            stubs: { DiscardSavedGameModal: true, CampaignSelectScreen: blank, MissionOverviewScreen: blank, BriefingScreen: blank, StartMissionScreen: blank, DebriefScreen: blank },
        },
    });
    return view;
}

beforeEach(() => {
    infosActions.set({ edition: "steam", features: editionFeatures("steam") } as Info);
    singleplayerActions.clear();
    singleplayerActions.loaded({ campaigns: [campaign], scenarios: [], tutorials: [], problems: [] } as SingleplayerContent);
    singleplayerActions.savesLoaded({ saves: [], unusable: [] });
    Object.assign(campaignFlow, { step: "select", campaign: undefined, tutorial: undefined, missionId: undefined, outcome: undefined, missionTimeMs: undefined });
    fakeMain();
});

afterEach(() => {
    view?.unmount();
    view = undefined;
});

describe("the results on the campaign's view", () => {
    it("show the mission time of a game that was played", async () => {
        const screen = showView();
        campaignFlowLogic.openMission(campaign, "mission01");
        campaignFlowLogic.start();

        await reportEnded({ item, missionId: "mission01", result: { outcome: "failure", durationMs: 492_000 } });
        await flushPromises();

        expect(screen.find(".results .word").text()).toBe("Defeat");
        expect(screen.find(".results .meta").text()).toContain("Mission time 08:12");
    });

    it("show no mission time for a result reported by hand, nor the time of the game played before it", async () => {
        const screen = showView();
        campaignFlowLogic.openMission(campaign, "mission01");
        campaignFlowLogic.start();
        await reportEnded({ item, missionId: "mission01", result: { outcome: "failure", durationMs: 492_000 } });
        await flushPromises();
        expect(screen.find(".results .meta").text()).toContain("Mission time 08:12");

        // BACK TO CAMPAIGN, then the same mission is failed by hand from its overview.
        campaignFlowLogic.next();
        campaignFlowLogic.openMission(campaign, "mission01");
        await flushPromises();
        expect(screen.find(".results").exists()).toBe(false);
        await campaignFlowLogic.finish("failure");
        await flushPromises();

        expect(screen.find(".results .word").text()).toBe("Defeat");
        expect(screen.find(".results .name").text()).toBe("Sample mission01");
        expect(screen.find(".results").text()).not.toContain("Mission time");
        expect(screen.find(".results").text()).not.toContain("08:12");
    });

    it("show no mission time for a mission passed by hand straight from its overview", async () => {
        const screen = showView();
        campaignFlowLogic.openMission(campaign, "mission01");

        await campaignFlowLogic.finish("victory");
        // The debrief has nothing to tell here; the player goes on to the results.
        campaignFlowLogic.results();
        await flushPromises();

        expect(screen.find(".results .word").text()).toBe("Victory");
        expect(screen.find(".results").text()).not.toContain("Mission time");
    });

    it("say why a win wasn't saved, and lead on to the next mission once it is", async () => {
        const screen = showView();
        campaignFlowLogic.openMission(campaign, "mission01");
        campaignFlowLogic.start();
        api.recordResult.mockResolvedValue({ status: "failed", reason: "save_failed" });

        await reportEnded({ item, missionId: "mission01", result: { outcome: "victory", durationMs: 492_000 } });
        campaignFlowLogic.results();
        await flushPromises();
        expect(screen.find(".unsaved .warning").text()).toBe("Your saved progress couldn't be changed. The log has the details.");
        expect(screen.find(".buttons").text()).toContain("Back to campaign");
        expect(screen.find(".buttons").text()).not.toContain("Next mission");

        fakeMain();
        await screen.find(".unsaved button").trigger("click");
        await flushPromises();
        expect(screen.find(".unsaved").exists()).toBe(false);
        expect(screen.find(".buttons").text()).toContain("Next mission");
    });
});
