// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, type Component } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import type { ShownMissionResult } from "@renderer/components/campaign/mission-result";
import type { SpokenLine } from "@renderer/components/campaign/spoken-lines";
import type { SingleplayerCampaign, SingleplayerContent } from "@shared/content/singleplayer";
import { MEDIA_URL, sampleCampaign } from "./sample-campaign";

// The flow's own neighbours are not what is tested: the scene it places, and the saves it reads progress from. Every
// mission is open, and the campaign is played at Medium, which the client words as "Challenging".
// The scene draws the mark of the mission's place on the planet, and says where it is on screen: here wherever a test
// puts it, or nowhere.
const marked = await vi.hoisted(async () => {
    const { reactive } = await import("vue");
    return { scene: reactive({ mark: null as { x: number; y: number; radius: number } | null }) };
});
vi.mock("@renderer/logic/scene", () => ({ LANDING: "landing", setContentPictures: () => undefined, scene: marked.scene }));
const saved = vi.hoisted(() => ({ suspendedOf: vi.fn(), continueMission: vi.fn(), missionUnplayable: vi.fn(), itemUnplayable: vi.fn() }));
vi.mock("@renderer/logic/singleplayer", () => ({
    singleplayerLogic: {
        campaignState: (campaign: SingleplayerCampaign) => ({ available: campaign.missions.map((m) => m.id), completed: [], finished: false, removed: [] }),
        campaignCompleted: () => false,
        tutorialsOf: () => [{ kind: "tutorial", source: "official", rootId: "official", id: "basics", language: {}, manifest: { titleKey: "t", descriptionKey: "d" } }],
        itemCompleted: () => false,
        saveProblem: () => undefined,
        itemUnplayable: saved.itemUnplayable,
        itemDifficulty: () => "Medium",
        missionUnplayable: saved.missionUnplayable,
        unplayableText: () => ({ key: "lobby.singleplayer.content.unplayable.noArchive", params: {} }),
        suspendedOf: saved.suspendedOf,
        suspendedUnusableText: () => "lobby.singleplayer.content.suspended.unusable.archiveChanged",
        continueMission: saved.continueMission,
        campaignDifficulty: () => "Medium",
        difficultyName: () => "lobby.singleplayer.content.difficulties.medium",
        // The campaign flow listens for a mission's game ending as soon as it is loaded.
        onMissionEnded: () => () => undefined,
    },
}));
// The leader line watches the picture it is tied to, which jsdom has no means of.
vi.stubGlobal(
    "ResizeObserver",
    class {
        observe() {}
        disconnect() {}
    }
);

const { i18n } = await import("@renderer/i18n");
// The lobby has few of these screens' own words in French, and says so each time it falls back to English for one.
i18n.global.missingWarn = false;
i18n.global.fallbackWarn = false;
const { campaignFlow, campaignFlowLogic } = await import("@renderer/logic/campaign-flow");
const { singleplayerActions } = await import("@renderer/store/singleplayer.store");
const { default: BriefingScreen } = await import("@renderer/components/campaign/BriefingScreen.vue");
const { default: DebriefScreen } = await import("@renderer/components/campaign/DebriefScreen.vue");
const { default: MissionOverviewScreen } = await import("@renderer/components/campaign/MissionOverviewScreen.vue");
const { default: ResultsScreen } = await import("@renderer/components/campaign/ResultsScreen.vue");

// The stage scales its screen to the window and the frame draws the necklace and the difficulty: neither is the
// screen's own. The frame's stand-in shows the two titles it is given and the screen's slots.
const CampaignStage = defineComponent({
    setup:
        (_, { slots }) =>
        () =>
            h("div", slots.default?.()),
});
const CampaignFrame = defineComponent({
    props: { small: String, large: String, leaveLabel: String },
    setup:
        (props, { slots }) =>
        () =>
            h("div", [h("span", { class: "frame-small" }, props.small), h("h1", { class: "frame-large" }, props.large), slots.default?.(), slots.above?.(), slots.action?.(), slots.below?.()]),
});

const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/:all(.*)", component: defineComponent({ render: () => h("div") }) }] });

let campaign: SingleplayerCampaign;
let shown: ReturnType<typeof mount> | undefined;

function show(screen: Component, props: Record<string, unknown> = {}) {
    shown = mount(screen, { props, global: { plugins: [router], stubs: { CampaignStage, CampaignFrame } } });
    return shown;
}

// A button of the screen, by the words on it.
const button = (screen: ReturnType<typeof mount>, words: string) => screen.findAll("button").find((found) => found.text() === words)!;

// Puts a mission of the sample campaign on show at a step of the flow.
function onShow(missionId: string, step: "overview" | "briefing" | "debrief" | "results", outcome?: "victory" | "failure") {
    Object.assign(campaignFlow, { step, campaign: { source: campaign.source, rootId: campaign.rootId, id: campaign.id }, tutorial: undefined, missionId, outcome });
}

// The sample campaign with one mission's own language files replaced.
function withLanguage(missionId: string, language: SingleplayerCampaign["missions"][number]["language"]) {
    campaign = { ...campaign, missions: campaign.missions.map((mission) => (mission.id === missionId ? { ...mission, language } : mission)) };
    singleplayerActions.loaded({ campaigns: [campaign], scenarios: [], tutorials: [], problems: [] } as SingleplayerContent);
}

const lines: SpokenLine[] = [
    { name: "Sample commander", line: "First sample line." },
    { name: "Sample scout", line: "Second sample line." },
];

beforeEach(() => {
    Object.values(saved).forEach((mock) => mock.mockReset());
    campaign = sampleCampaign();
    singleplayerActions.clear();
    singleplayerActions.loaded({ campaigns: [campaign], scenarios: [], tutorials: [], problems: [] } as SingleplayerContent);
    i18n.global.locale.value = "en";
    marked.scene.mark = { x: 0.25, y: 0.5, radius: 0.125 };
});

afterEach(() => {
    shown?.unmount();
    shown = undefined;
    i18n.global.locale.value = "en";
});

describe("the briefing", () => {
    it("shows the title, the description and the picture of a mission that has them all", () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);

        expect(screen.find(".frame-small").text()).toBe("Sample Campaign");
        expect(screen.find(".frame-large").text()).toBe("Sample mission01");
        expect(screen.find(".mission .text").text()).toBe("Start mission. Win: unlocks mission02, removes tutorial. Lose: nothing unlocks.");
        expect(screen.find(".intel").attributes("style")).toContain(`${MEDIA_URL}/mission01_image.png`);
        expect(screen.find(".intel").text()).toBe("Intel");
        expect(screen.find(".leader").exists()).toBe(true);
    });

    it("ties the picture to the site's mark only while the scene has one to be seen", async () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);
        expect(screen.find(".leader line").exists()).toBe(true);

        // The camera sets off for another place, or the site turns out of sight.
        marked.scene.mark = null;
        await nextTick();
        expect(screen.find(".leader").exists()).toBe(false);
        expect(screen.find(".intel").exists()).toBe(true);

        marked.scene.mark = { x: 0.6, y: 0.4, radius: 0.04 };
        await nextTick();
        expect(screen.find(".leader line").exists()).toBe(true);
    });

    it("draws no speaker, hints, objectives or arsenal: the content has none", () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);

        expect(screen.find(".ui-speaker").exists()).toBe(false);
        expect(screen.find(".hints").exists()).toBe(false);
        expect(screen.find(".ui-objectives").exists()).toBe(false);
        expect(screen.find(".arsenal").exists()).toBe(false);
    });

    it("leaves out the picture and the description of a mission that has neither", () => {
        withLanguage("mission02", { en: { "missions.mission02.title": "Sample mission02", "missions.mission02.description": "" } });
        onShow("mission02", "briefing");
        const screen = show(BriefingScreen);

        expect(screen.find(".frame-large").text()).toBe("Sample mission02");
        expect(screen.find(".mission").exists()).toBe(false);
        expect(screen.find(".intel").exists()).toBe(false);
        expect(screen.find(".leader").exists()).toBe(false);
        // The mission can still be started.
        expect(button(screen, "Start mission").attributes("disabled")).toBeUndefined();
    });

    it("never shows a language key in place of a description no table has", () => {
        withLanguage("mission02", { en: { "missions.mission02.title": "Sample mission02" } });
        onShow("mission02", "briefing");
        const screen = show(BriefingScreen);

        expect(screen.find(".mission").exists()).toBe(false);
        expect(screen.text()).not.toContain("missions.mission02.description");
    });

    it("shows the mission in the lobby's language, and in English where the content has no translation", async () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);

        i18n.global.locale.value = "fr";
        await flushPromises();

        expect(screen.find(".frame-small").text()).toBe("Campagne d'exemple");
        expect(screen.find(".frame-large").text()).toBe("Mission d'exemple 01");
        expect(screen.find(".mission .text").text()).toBe("Start mission. Win: unlocks mission02, removes tutorial. Lose: nothing unlocks.");
    });

    it("steps through the lines it is given, and ends the conversation after the last", async () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen, { lines });

        expect(screen.find(".ui-speaker .name").text()).toBe("Sample commander");
        expect(screen.find(".ui-speaker .line").text()).toBe("First sample line.");
        expect(screen.findAll(".ui-speaker .other")).toHaveLength(2);

        await screen.find(".hints .hint").trigger("click");
        expect(screen.find(".ui-speaker .name").text()).toBe("Sample scout");
        expect(screen.find(".ui-speaker .line").text()).toBe("Second sample line.");

        // Past the last line nobody is speaking, and the briefing stays, with the log as the one hint left.
        await screen.find(".hints .hint").trigger("click");
        expect(screen.find(".ui-speaker").exists()).toBe(false);
        expect(screen.findAll(".hints .hint").map((hint) => hint.text().replace(/\s+/g, " "))).toEqual(["Log L"]);
        expect(campaignFlow.step).toBe("briefing");
    });
});

describe("the briefing of a mission left part-way", () => {
    const suspended = { missionId: "basics", savedAt: "2026-12-17T10:00:00.000Z" };
    const labels = (screen: ReturnType<typeof mount>) => screen.findAll("button").map((found) => found.text());

    beforeEach(() => {
        saved.suspendedOf.mockImplementation((kind: string) => (kind === "tutorial" ? suspended : undefined));
        Object.assign(campaignFlow, { step: "briefing", campaign: undefined, tutorial: { source: "official", rootId: "official" }, missionId: "basics", confirmingDiscard: undefined });
    });

    it("continues a tutorial mission, which has no overview to be continued from", async () => {
        saved.continueMission.mockResolvedValue(undefined);
        const screen = show(BriefingScreen);
        expect(labels(screen)).toEqual(["Continue mission", "Restart mission"]);

        await button(screen, "Continue mission").trigger("click");

        expect(saved.continueMission).toHaveBeenCalledExactlyOnceWith("tutorial", expect.objectContaining({ id: "basics" }));
        expect(campaignFlow.step).toBe("start");
    });

    it("asks before the tutorial mission is restarted over its saved game", async () => {
        const screen = show(BriefingScreen);
        await button(screen, "Restart mission").trigger("click");

        expect(campaignFlow).toMatchObject({ step: "briefing", confirmingDiscard: true });
    });

    it("says why a saved game can't be continued, and offers the tutorial mission from the start", () => {
        saved.suspendedOf.mockReturnValue({ ...suspended, unusable: "archive_changed" });
        const screen = show(BriefingScreen);

        expect(screen.find(".warning").text()).toBe("This saved game can't be continued: the mission has been updated since it was saved.");
        expect(labels(screen)).toEqual(["Start mission"]);
    });

    it("offers neither where this install can't play the tutorial mission", () => {
        saved.itemUnplayable.mockReturnValue({ noArchive: true });
        const screen = show(BriefingScreen);

        for (const found of screen.findAll("button")) expect(found.attributes("disabled")).toBeDefined();
        expect(screen.find(".warning").exists()).toBe(true);
    });

    it("leaves a campaign's to the overview", () => {
        saved.suspendedOf.mockReturnValue({ ...suspended, missionId: "mission01" });
        onShow("mission01", "briefing");

        expect(labels(show(BriefingScreen))).toEqual(["Start mission"]);
    });
});

describe("the mission overview", () => {
    it("shows the mission's title and description", () => {
        onShow("mission02", "overview");
        const screen = show(MissionOverviewScreen, { campaign });

        expect(screen.find(".frame-large").text()).toBe("Sample mission02");
        // The mission's name stands over the mark the scene draws, just clear of its top.
        expect(screen.find(".ui-site-marker .label").text()).toBe("3. Sample mission02");
        expect(screen.find(".ui-site-marker").attributes("style")).toContain("left: 25%; top: 37.5%;");
        // Every mission is open and none is won, so the first is the next one and this is not it.
        expect(screen.find(".scene .kicker").text()).toBe("Mission 03");
        expect(screen.find(".scene .text").text()).toBe("Win: unlocks missionA and missionB. Lose: brings tutorial back.");
    });

    it("names the site only while the scene has its mark to be seen, and follows the mark", async () => {
        onShow("mission02", "overview");
        marked.scene.mark = null;
        const screen = show(MissionOverviewScreen, { campaign });

        // Still pictures, a camera on its way to the place, a site out of sight: no mark, and so no name by it.
        expect(screen.find(".ui-site-marker").exists()).toBe(false);
        expect(screen.find(".frame-large").text()).toBe("Sample mission02");

        marked.scene.mark = { x: 0.5, y: 0.5, radius: 0.125 };
        await nextTick();
        expect(screen.find(".ui-site-marker .label").text()).toBe("3. Sample mission02");
        expect(screen.find(".ui-site-marker").attributes("style")).toContain("left: 50%; top: 37.5%;");

        // The camera moves on the same place: the name goes with the mark.
        marked.scene.mark = { x: 0.25, y: 0.75, radius: 0.25 };
        await nextTick();
        expect(screen.find(".ui-site-marker").attributes("style")).toContain("left: 25%; top: 50%;");

        marked.scene.mark = null;
        await nextTick();
        expect(screen.find(".ui-site-marker").exists()).toBe(false);
    });

    it("keeps the panel, without a paragraph, for a mission with no description", () => {
        withLanguage("mission02", { en: { "missions.mission02.title": "Sample mission02", "missions.mission02.description": "" } });
        onShow("mission02", "overview");
        const screen = show(MissionOverviewScreen, { campaign });

        expect(screen.find(".scene .kicker").exists()).toBe(true);
        expect(screen.find(".scene .text").exists()).toBe(false);
    });

    it("finds a mission's text in the campaign's shared language files", () => {
        onShow("tutorial", "overview");
        const screen = show(MissionOverviewScreen, { campaign });

        expect(screen.find(".frame-large").text()).toBe("Campaign-wide tutorial title");
        expect(screen.find(".scene .text").text()).toContain("Start mission, always replayable.");
    });

    describe("of the mission left part-way", () => {
        const suspended = { missionId: "mission01", savedAt: "2026-12-17T10:00:00.000Z" };
        const disabled = (screen: ReturnType<typeof mount>, words: string) => button(screen, words).attributes("disabled") !== undefined;

        beforeEach(() => {
            saved.suspendedOf.mockReturnValue(suspended);
            onShow("mission01", "overview");
        });

        it("goes to the start screen while the mission is continued, and back here once that failed", async () => {
            saved.continueMission.mockResolvedValue("lobby.logic.singleplayer.launchFailures.launchFailed");
            const screen = show(MissionOverviewScreen, { campaign });
            expect(screen.find(".warning").exists()).toBe(false);

            await button(screen, "Continue mission").trigger("click");
            await flushPromises();
            expect(saved.continueMission).toHaveBeenCalledExactlyOnceWith("campaign", expect.objectContaining({ id: campaign.id }));
            expect(campaignFlow).toMatchObject({ step: "start", launchFailure: "lobby.logic.singleplayer.launchFailures.launchFailed" });

            campaignFlowLogic.back();
            expect(campaignFlow).toMatchObject({ step: "overview", missionId: "mission01" });
        });

        it("says why a saved game can't be continued instead of offering it, and still offers the mission from the start", () => {
            saved.suspendedOf.mockReturnValue({ ...suspended, unusable: "archive_changed" });
            const screen = show(MissionOverviewScreen, { campaign });

            expect(screen.find(".warning").text()).toBe("This saved game can't be continued: the mission has been updated since it was saved.");
            expect(button(screen, "Continue mission")).toBeUndefined();
            expect(disabled(screen, "Restart mission")).toBe(false);
            expect(screen.findAll("button").filter((found) => found.text() === "Replay briefing")).toHaveLength(1);
        });

        it("does not offer to continue a mission this install can't play", () => {
            saved.missionUnplayable.mockReturnValue({ noArchive: true });
            const screen = show(MissionOverviewScreen, { campaign });

            expect(disabled(screen, "Continue mission")).toBe(true);
            expect(screen.find(".warning").exists()).toBe(true);
        });
    });
});

describe("the debrief", () => {
    it("draws nothing and goes on to the results when there is nothing to tell", async () => {
        onShow("mission01", "debrief", "victory");
        const screen = show(DebriefScreen);
        await flushPromises();

        expect(campaignFlow.step).toBe("results");
        expect(screen.find(".debrief").exists()).toBe(false);
        expect(screen.text()).toBe("");
    });

    it("tells the lines it is given, then goes on to the results", async () => {
        onShow("mission01", "debrief", "victory");
        const screen = show(DebriefScreen, { lines });
        await flushPromises();

        expect(campaignFlow.step).toBe("debrief");
        expect(screen.find(".ui-title-plate .large").text()).toBe("Sample mission01");
        expect(screen.find(".ui-speaker .line").text()).toBe("First sample line.");

        // A click anywhere is the next line.
        await screen.find(".next").trigger("click");
        expect(screen.find(".ui-speaker .line").text()).toBe("Second sample line.");
        expect(campaignFlow.step).toBe("debrief");

        await screen.find(".next").trigger("click");
        expect(campaignFlow.step).toBe("results");
    });
});

describe("the results", () => {
    const result: ShownMissionResult = {
        durationMs: 492_000,
        objectives: [{ text: "Sample objective one", status: "done" }, { text: "Sample objective two", status: "failed" }, { text: "Sample objective three" }],
        rewards: [{ title: "Sample reward", text: "Sample reason" }, { title: "Reward without a reason" }],
    };

    it("shows the outcome, the mission and the difficulty, and nothing of a result it was not given", () => {
        onShow("mission01", "results", "victory");
        const screen = show(ResultsScreen);

        expect(screen.find(".word").text()).toBe("Victory");
        expect(screen.find(".name").text()).toBe("Sample mission01");
        expect(screen.find(".meta").text()).toBe("Difficulty: Challenging");
        expect(screen.find(".rank").exists()).toBe(true);
        expect(screen.find(".rewards").exists()).toBe(false);
        expect(screen.find(".side").exists()).toBe(false);
        expect(screen.find(".ui-objectives").exists()).toBe(false);
        expect(screen.find(".codex").exists()).toBe(false);
        expect(screen.text()).not.toContain("--:--");
    });

    it("shows the mission time, the rewards and the objectives of the result it is given", () => {
        onShow("mission01", "results", "victory");
        const screen = show(ResultsScreen, { result });

        expect(screen.find(".meta").text()).toBe("Difficulty: Challenging · Mission time 08:12");
        expect(screen.findAll(".reward-title").map((reward) => reward.text())).toEqual(["Sample reward", "Reward without a reason"]);
        expect(screen.findAll(".reward-text").map((reward) => reward.text())).toEqual(["Sample reason"]);
        expect(screen.findAll(".ui-objectives .row .text").map((row) => row.text())).toEqual(["Sample objective one", "Sample objective two", "Sample objective three"]);
        expect(screen.findAll(".ui-objectives .status")).toHaveLength(2);
    });

    it("leaves out each part of a result that is empty", () => {
        onShow("mission01", "results", "victory");
        const screen = show(ResultsScreen, { result: { objectives: [], rewards: [] } });

        expect(screen.find(".meta").text()).toBe("Difficulty: Challenging");
        expect(screen.find(".rewards").exists()).toBe(false);
        expect(screen.find(".side").exists()).toBe(false);
    });

    it("shows a defeat with no rank, rewards or tip", () => {
        onShow("mission01", "results", "failure");
        const screen = show(ResultsScreen, { result });

        expect(screen.find(".word").text()).toBe("Defeat");
        expect(screen.find(".rank").exists()).toBe(false);
        expect(screen.find(".rewards").exists()).toBe(false);
        expect(screen.find(".tip").text()).toBe("Complete the mission to earn a rank.");
        // What the game told of the mission is shown for a defeat too.
        expect(screen.find(".meta").text()).toBe("Difficulty: Challenging · Mission time 08:12");
        expect(screen.find(".ui-objectives").exists()).toBe(true);
    });

    it("names the mission in the lobby's language", async () => {
        onShow("mission01", "results", "victory");
        const screen = show(ResultsScreen);

        i18n.global.locale.value = "fr";
        await flushPromises();

        expect(screen.find(".name").text()).toBe("Mission d'exemple 01");
    });

    it("leads on to the next mission", async () => {
        onShow("mission01", "results", "victory");
        const screen = show(ResultsScreen);

        await button(screen, "Next mission").trigger("click");
        expect(campaignFlow.step).toBe("overview");
    });
});
