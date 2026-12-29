// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The campaign flow's development moves: opening any mission of a campaign, reached or not, and passing or failing
// the mission on show without playing it. The real singleplayer logic records each result; main is stood in for, and
// the scene the flow places is not what is tested.

import { enableAutoUnmount, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick } from "vue";
import { applyResult, countPlay } from "@shared/content/campaign-progress";
import type { MissionEnded } from "@shared/content/mission-result";
import { saveKey, type ReportedResult, type SingleplayerSave } from "@shared/content/save";
import type { CampaignConfig } from "@shared/content/schema/campaign-config";
import type { SingleplayerCampaign, SingleplayerContent, SingleplayerItemRef, SingleplayerKind } from "@shared/content/singleplayer";

const api = vi.hoisted(() => ({
    startSave: vi.fn(async () => ({ status: "failed", reason: "save_failed" })),
    launch: vi.fn(async () => ({ status: "success", data: undefined })),
    recordResult: vi.fn(),
    onSaveChanged: vi.fn(),
    onSuspendedChanged: vi.fn(),
    onMissionEnded: vi.fn(),
}));
vi.mock("@renderer/api/singleplayer", () => ({ singleplayerApi: api }));
vi.mock("@renderer/logic/scene", () => ({ scene: { to: null, phase: "arrived", travelling: false }, same: () => true, LANDING: "landing", setContentPictures: () => undefined }));

const { campaignFlow, campaignFlowLogic, canFinish, devCampaign, devMissions, entries, nextEntry } = await import("@renderer/logic/campaign-flow");
const { pearlSelect, usePearls } = await import("@renderer/components/campaign/pearls");
const { default: CampaignNecklace } = await import("@renderer/components/campaign/CampaignNecklace.vue");
const { initSingleplayerLogic } = await import("@renderer/logic/singleplayer");
const { settingsActions } = await import("@renderer/store/settings.store");
const { singleplayerActions } = await import("@renderer/store/singleplayer.store");

// What main reports once a game has closed. Gives a promise that settles once the flow has moved on.
let reportEnded!: (ended: MissionEnded) => Promise<void>;
api.onMissionEnded.mockImplementation((handler) => (reportEnded = handler));
initSingleplayerLogic();

// A campaign of three missions in a line: winning each opens the next, and the third ends it.
const config = {
    missions: { first: { victoryUnlocks: ["second"] }, second: { victoryUnlocks: ["third"] }, third: {} },
    startMission: ["first"],
    finalMission: ["third"],
} as unknown as CampaignConfig;
const mission = (id: string) => ({ id, language: { en: { [`${id}.title`]: `Sample ${id}` } }, manifest: { titleKey: `${id}.title`, descriptionKey: "d" } });
const campaign = {
    kind: "campaign",
    source: "official",
    rootId: "official",
    id: "line",
    language: {},
    config,
    difficulties: ["Easy", "Medium"],
    defaultDifficulty: "Medium",
    missions: ["first", "second", "third"].map(mission),
} as unknown as SingleplayerCampaign;
// A second official campaign, and one of the player's own, which the flow does not play.
const other = {
    ...campaign,
    id: "other",
    missions: ["alpha", "beta"].map(mission),
    config: { missions: { alpha: {}, beta: {} }, startMission: ["alpha"], finalMission: ["beta"] },
} as unknown as SingleplayerCampaign;
const own = { ...campaign, source: "custom", rootId: "custom", id: "own" } as unknown as SingleplayerCampaign;
const content = (campaigns: SingleplayerCampaign[]) => ({ campaigns, scenarios: [], tutorials: [], problems: [] }) as unknown as SingleplayerContent;

const line = { kind: "campaign", source: "official", rootId: "official", id: "line" } as const;

// Stands in for main, which applies each result under the campaign's rules and returns the save as written.
const disk = new Map<string, SingleplayerSave>();
function fakeMain() {
    disk.clear();
    api.recordResult.mockReset();
    api.recordResult.mockImplementation(async (kind: SingleplayerKind, ref: SingleplayerItemRef, result: ReportedResult) => {
        const key = saveKey(kind, ref);
        const save = disk.get(key) ?? { formatVersion: 1, item: { kind, source: ref.source, rootId: ref.rootId, id: ref.id }, plays: {}, recent: [] };
        const updated = { ...save, ...(kind === "campaign" ? applyResult(config, save, result) : { plays: countPlay(save.plays, result.missionId, result.outcome) }) };
        disk.set(key, updated);
        return { status: "success", data: structuredClone(updated) };
    });
}

const place = () => ({ step: campaignFlow.step, missionId: campaignFlow.missionId, outcome: campaignFlow.outcome });
// Each mission of the track on show, as the save has it.
const progress = () => entries.value.map((entry) => `${entry.id}:${entry.completed ? "won" : entry.available ? "open" : "locked"}`);

enableAutoUnmount(afterEach);

beforeEach(() => {
    singleplayerActions.clear();
    singleplayerActions.loaded(content([own, campaign, other]));
    singleplayerActions.savesLoaded({ saves: [], unusable: [] });
    Object.assign(campaignFlow, { step: "select", campaign: undefined, tutorial: undefined, missionId: undefined, outcome: undefined, missionTimeMs: undefined });
    settingsActions.changed({ devMode: true });
    fakeMain();
});

describe("the missions that can be opened by hand", () => {
    it("are every mission of the first official campaign, in its order, while none is open", () => {
        expect(devCampaign.value?.id).toBe("line");
        expect(devMissions.value.map((entry) => [entry.number, entry.id, entry.available])).toEqual([
            [1, "first", true],
            [2, "second", false],
            [3, "third", false],
        ]);
    });

    it("are those of the campaign the flow has open, and still are back on campaign select", () => {
        campaignFlowLogic.open(other);
        expect(devMissions.value.map((entry) => entry.id)).toEqual(["alpha", "beta"]);

        campaignFlowLogic.toSelect();
        expect(devMissions.value.map((entry) => entry.id)).toEqual(["alpha", "beta"]);
    });

    it("are none where the install has no official campaign", () => {
        singleplayerActions.loaded(content([own]));

        expect(devCampaign.value).toBeUndefined();
        expect(devMissions.value).toEqual([]);
    });
});

describe("opening a mission by hand", () => {
    it("puts a mission the save has not reached on show at its overview, and leaves the save as it was", () => {
        campaignFlowLogic.openMission(campaign, "third");

        expect(place()).toEqual({ step: "overview", missionId: "third", outcome: undefined });
        expect(campaignFlow.campaign).toEqual({ source: "official", rootId: "official", id: "line" });
        expect(progress()).toEqual(["first:open", "second:locked", "third:locked"]);
        // What is next to play has not moved.
        expect(nextEntry.value?.id).toBe("first");
        expect(api.recordResult).not.toHaveBeenCalled();
    });

    it("leaves the tutorial for the campaign", () => {
        campaignFlowLogic.openTutorial("official", "official");

        campaignFlowLogic.openMission(campaign, "second");

        expect(campaignFlow.tutorial).toBeUndefined();
        expect(place()).toEqual({ step: "overview", missionId: "second", outcome: undefined });
    });

    it("puts away a result that was on show, with its mission time", async () => {
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.start();
        await reportEnded({ item: line, missionId: "first", result: { outcome: "failure", durationMs: 120_000 } });
        expect(campaignFlow.missionTimeMs).toBe(120_000);

        campaignFlowLogic.openMission(campaign, "third");

        expect(place()).toEqual({ step: "overview", missionId: "third", outcome: undefined });
        expect(campaignFlow.missionTimeMs).toBeUndefined();
    });

    it("does not open a mission the campaign does not have", () => {
        campaignFlowLogic.open(campaign);

        campaignFlowLogic.openMission(campaign, "elsewhere");

        expect(place()).toEqual({ step: "overview", missionId: "first", outcome: undefined });
    });
});

describe("passing or failing the mission on show by hand", () => {
    it("passes it from the overview without a game: recorded once as a played win is, the next mission opened, the debrief shown", async () => {
        campaignFlowLogic.open(campaign);
        expect(canFinish.value).toBe(true);

        await campaignFlowLogic.finish("victory");

        expect(api.recordResult).toHaveBeenCalledExactlyOnceWith("campaign", expect.objectContaining(line), { missionId: "first", outcome: "victory" });
        expect(place()).toEqual({ step: "debrief", missionId: "first", outcome: "victory" });
        expect(progress()).toEqual(["first:won", "second:open", "third:locked"]);
    });

    it("fails it from the briefing without a game: recorded once as a played loss is, nothing opened, the results shown", async () => {
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.briefing();
        expect(canFinish.value).toBe(true);

        await campaignFlowLogic.finish("failure");

        expect(api.recordResult).toHaveBeenCalledExactlyOnceWith("campaign", expect.objectContaining(line), { missionId: "first", outcome: "failure" });
        expect(place()).toEqual({ step: "results", missionId: "first", outcome: "failure" });
        expect(progress()).toEqual(["first:open", "second:locked", "third:locked"]);
    });

    it("leaves the flow where a played result leaves it, with the same save", async () => {
        campaignFlowLogic.open(campaign);
        await campaignFlowLogic.finish("victory");
        const byHand = { place: place(), progress: progress(), save: structuredClone(disk.get(saveKey("campaign", line))) };

        singleplayerActions.savesLoaded({ saves: [], unusable: [] });
        fakeMain();
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.start();
        await reportEnded({ item: line, missionId: "first", result: { outcome: "victory", durationMs: 615_500 } });

        expect({ place: place(), progress: progress(), save: disk.get(saveKey("campaign", line)) }).toEqual(byHand);
    });

    it("walks a new player through the whole campaign, a pass at a time", async () => {
        campaignFlowLogic.open(campaign);

        for (const id of ["first", "second", "third"]) {
            expect(place()).toEqual({ step: "overview", missionId: id, outcome: undefined });
            await campaignFlowLogic.finish("victory");
            campaignFlowLogic.results();
            campaignFlowLogic.next();
        }

        expect(progress()).toEqual(["first:won", "second:won", "third:won"]);
        expect(api.recordResult).toHaveBeenCalledTimes(3);
    });

    it("passes a mission the save had not reached, by the campaign's own rules: what it unlocks opens, what came before stays", async () => {
        campaignFlowLogic.openMission(campaign, "second");

        await campaignFlowLogic.finish("victory");

        expect(place()).toEqual({ step: "debrief", missionId: "second", outcome: "victory" });
        expect(progress()).toEqual(["first:open", "second:won", "third:open"]);
    });

    it("cannot be done on campaign select, nor while a result is on show", async () => {
        expect(canFinish.value).toBe(false);

        campaignFlowLogic.open(campaign);
        await campaignFlowLogic.finish("victory");
        expect(canFinish.value).toBe(false);
        campaignFlowLogic.results();
        expect(canFinish.value).toBe(false);

        campaignFlowLogic.next();
        expect(canFinish.value).toBe(true);
        campaignFlowLogic.toSelect();
        expect(canFinish.value).toBe(false);
    });
});

describe("the mission time of a result reported by hand", () => {
    it("is none, as no game ran", async () => {
        campaignFlowLogic.open(campaign);

        await campaignFlowLogic.finish("victory");

        expect(campaignFlow.outcome).toBe("victory");
        expect(campaignFlow.missionTimeMs).toBeUndefined();
    });

    it("is none after an earlier game's result had one: retried, then failed by hand", async () => {
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.start();
        await reportEnded({ item: line, missionId: "first", result: { outcome: "failure", durationMs: 120_000 } });
        expect(campaignFlow.missionTimeMs).toBe(120_000);

        // RESTART MISSION, and this time the result is reported by hand.
        campaignFlowLogic.retry();
        expect(campaignFlow.missionTimeMs).toBeUndefined();
        await campaignFlowLogic.finish("failure");

        expect(place()).toEqual({ step: "results", missionId: "first", outcome: "failure" });
        expect(campaignFlow.missionTimeMs).toBeUndefined();
    });

    it("is none for the next mission after a played one: won in a game, then the next passed by hand", async () => {
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.start();
        await reportEnded({ item: line, missionId: "first", result: { outcome: "victory", durationMs: 615_500 } });
        campaignFlowLogic.results();
        expect(campaignFlow.missionTimeMs).toBe(615_500);
        campaignFlowLogic.next();

        await campaignFlowLogic.finish("victory");

        expect(place()).toEqual({ step: "debrief", missionId: "second", outcome: "victory" });
        expect(campaignFlow.missionTimeMs).toBeUndefined();
    });

    it("replaces the time of a result still on show, should one be reported over it", async () => {
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.start();
        await reportEnded({ item: line, missionId: "first", result: { outcome: "failure", durationMs: 120_000 } });

        // Nothing in the client offers this while a result is on show; the flow is sound all the same.
        await campaignFlowLogic.finish("victory");

        expect(campaignFlow.outcome).toBe("victory");
        expect(campaignFlow.missionTimeMs).toBeUndefined();
    });

    it("is not taken from a game that closes after the result was reported by hand", async () => {
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.start();
        await campaignFlowLogic.finish("failure");

        // The game launched from the start screen closes later, with its own result and time.
        await reportEnded({ item: line, missionId: "first", result: { outcome: "victory", durationMs: 615_500 } });

        expect(place()).toEqual({ step: "results", missionId: "first", outcome: "failure" });
        expect(campaignFlow.missionTimeMs).toBeUndefined();
    });
});

describe("the necklace's pearls", () => {
    // The pearls as a screen has them, and what a click on one does.
    function pearls() {
        let made!: ReturnType<typeof usePearls>;
        mount(
            defineComponent({
                setup() {
                    made = usePearls();
                    return () => h("div");
                },
            })
        );
        return made.value.map((pearl) => `${pearl.n}:${pearl.locked ? "locked" : "open"}`);
    }

    it("leave out the missions the save has not reached while dev mode is off", () => {
        settingsActions.changed({ devMode: false });
        campaignFlowLogic.open(campaign);

        expect(pearls()).toEqual(["1:open"]);
    });

    it("have every mission in dev mode, none locked, so a mission not reached can be opened from the necklace", () => {
        campaignFlowLogic.open(campaign);

        expect(pearls()).toEqual(["1:open", "2:open", "3:open"]);

        // A click on the third pearl, as the screens wire it.
        pearlSelect((id) => campaignFlowLogic.showMission(id))(3);
        expect(place()).toEqual({ step: "overview", missionId: "third", outcome: undefined });
    });

    it("on the campaign's necklace, are not there for a mission not reached with dev mode off, and open its overview in dev mode", async () => {
        settingsActions.changed({ devMode: false });
        campaignFlowLogic.open(campaign);
        const frame = mount(CampaignNecklace, { global: { stubs: { CampaignStage: { template: "<div><slot /></div>" } } } });
        const third = () => frame.findAll(".ui-necklace .pearl")[2];

        expect(frame.findAll(".ui-necklace .pearl").map((pearl) => pearl.attributes("disabled") !== undefined)).toEqual([false]);
        expect(frame.findAll(".ui-necklace .pearl .number").map((number) => number.text())).toEqual(["1"]);

        settingsActions.changed({ devMode: true });
        await nextTick();
        expect(frame.findAll(".ui-necklace .pearl").map((pearl) => pearl.attributes("disabled") !== undefined)).toEqual([false, false, false]);
        await third().trigger("click");
        expect(place()).toEqual({ step: "overview", missionId: "third", outcome: undefined });
    });
});
