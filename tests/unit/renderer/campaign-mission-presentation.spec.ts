// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The campaign screens with a pack's presentation material: the tiny pack of tests/fixtures/branding-pack, read as
// main reads it. mission01 has every part, mission02 only objectives, and the tutorial mission nothing.

import path from "path";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, type Component } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { readMissionPresentations } from "@main/config/mission-presentation";
import type { Info } from "@main/services/info.service";
import { toBarUrl } from "@shared/bar-url";
import type { SingleplayerCampaign, SingleplayerContent } from "@shared/content/singleplayer";
import type { MissionPresentations } from "@shared/mission-presentation";
import { MEDIA_URL, sampleCampaign } from "./sample-campaign";

// The scene draws the mark of the mission's place on the planet, and says where it is on screen: here wherever a test
// puts it, or nowhere.
const marked = await vi.hoisted(async () => {
    const { reactive } = await import("vue");
    return { scene: reactive({ mark: null as { x: number; y: number; radius: number } | null }) };
});
vi.mock("@renderer/logic/scene", () => ({ LANDING: "landing", setContentPictures: () => undefined, scene: marked.scene }));
vi.mock("@renderer/logic/singleplayer", () => ({
    singleplayerLogic: {
        campaignState: (campaign: SingleplayerCampaign) => ({ available: campaign.missions.map((m) => m.id), completed: [], finished: false, removed: [] }),
        campaignCompleted: () => false,
        tutorialsOf: () => [],
        missionUnplayable: () => undefined,
        suspendedOf: () => undefined,
        campaignDifficulty: () => "Medium",
        difficultyName: () => "lobby.singleplayer.content.difficulties.medium",
        // The campaign flow listens for a mission's game ending as soon as it is loaded.
        onMissionEnded: () => () => undefined,
    },
}));
// No sound is made: what the screens ask of the player is kept.
const { sound } = vi.hoisted(() => ({ sound: { play: vi.fn(), stop: vi.fn() } }));
vi.mock("@renderer/audio/sound-bites", () => ({ soundBites: sound }));
vi.stubGlobal(
    "ResizeObserver",
    class {
        observe() {}
        disconnect() {}
    }
);

const { i18n } = await import("@renderer/i18n");
i18n.global.missingWarn = false;
i18n.global.fallbackWarn = false;
const { brandingLogic } = await import("@renderer/logic/branding");
const { campaignFlow } = await import("@renderer/logic/campaign-flow");
const { infosActions } = await import("@renderer/store/infos.store");
const { singleplayerActions } = await import("@renderer/store/singleplayer.store");
const { default: BriefingScreen } = await import("@renderer/components/campaign/BriefingScreen.vue");
const { default: DebriefScreen } = await import("@renderer/components/campaign/DebriefScreen.vue");
const { default: ResultsScreen } = await import("@renderer/components/campaign/ResultsScreen.vue");

const PACK = path.resolve(__dirname, "../../fixtures/branding-pack");
const inPack = (...steps: string[]) => toBarUrl(path.join(PACK, "missions", ...steps));
const read = readMissionPresentations(PACK, { info: () => undefined, warn: () => undefined }) as MissionPresentations;

// Sounds for the first and the last line of mission01's briefing and the first of its debrief. No file is behind
// them: nothing here plays one.
const LINE_1 = "bar://sample/line-01.ogg";
const LINE_3 = "bar://sample/line-03.ogg";
const DEBRIEF_LINE_1 = "bar://sample/debrief-01.ogg";

// The pack's material, with whatever a test changes in its own copy of mission01.
function withPack(change?: (mission: MissionPresentations[string]["missions"][string]) => void) {
    const missions = structuredClone(read);
    const mission = missions["sample-campaign"].missions.mission01;
    mission.briefing!.frames[0].sound = LINE_1;
    mission.briefing!.frames[2].sound = LINE_3;
    mission.debrief!.frames[0].sound = DEBRIEF_LINE_1;
    change?.(mission);
    infosActions.set({ branding: { backgrounds: [], intro: [], fonts: [], textures: [], missions } } as unknown as Info);
}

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
            h("div", [h("h1", { class: "frame-large" }, props.large), slots.default?.(), slots.above?.(), slots.action?.(), slots.below?.()]),
});

const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/:all(.*)", component: defineComponent({ render: () => h("div") }) }] });

let campaign: SingleplayerCampaign;
let shown: ReturnType<typeof mount> | undefined;

function show(screen: Component, props: Record<string, unknown> = {}) {
    shown = mount(screen, { props, global: { plugins: [router], stubs: { CampaignStage, CampaignFrame } } });
    return shown;
}

const button = (screen: ReturnType<typeof mount>, words: string) => screen.findAll("button").find((found) => found.text().startsWith(words))!;
const texts = (screen: ReturnType<typeof mount>, selector: string) => screen.findAll(selector).map((found) => found.text());

function onShow(missionId: string, step: "briefing" | "debrief" | "results", outcome?: "victory" | "failure") {
    Object.assign(campaignFlow, { step, campaign: { source: campaign.source, rootId: campaign.rootId, id: campaign.id }, tutorial: undefined, missionId, outcome });
}

beforeEach(() => {
    campaign = sampleCampaign();
    singleplayerActions.clear();
    singleplayerActions.loaded({ campaigns: [campaign], scenarios: [], tutorials: [], problems: [] } as SingleplayerContent);
    i18n.global.locale.value = "en";
    brandingLogic.setBrandedMode(true);
    withPack();
    sound.play.mockClear();
    sound.stop.mockClear();
    marked.scene.mark = { x: 0.25, y: 0.5, radius: 0.125 };
});

afterEach(() => {
    shown?.unmount();
    shown = undefined;
    i18n.global.locale.value = "en";
});

describe("the briefing of a mission the pack has everything for", () => {
    it("draws the speaker with their portrait, the objectives, the intel picture with its caption, and the arsenal", () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);

        expect(screen.find(".frame-large").text()).toBe("Sample mission01");
        expect(screen.find(".ui-speaker .name").text()).toBe("Sample Commander");
        expect(screen.find(".ui-speaker .line").text()).toBe("We land at dawn.");
        expect(screen.find(".ui-speaker .face").attributes("src")).toBe(inPack("_shared", "portrait-commander.svg"));
        // Everyone who speaks, the one speaking outlined.
        expect(screen.findAll(".ui-speaker .other")).toHaveLength(3);
        expect(screen.findAll(".ui-speaker .other")[0].classes()).toContain("is-speaking");
        expect(screen.find(".hints").exists()).toBe(true);

        expect(texts(screen, ".objectives .row .text")).toEqual(["Take the ridge", "Hold it until relieved"]);

        expect(screen.find(".intel").attributes("style")).toContain(inPack("sample-campaign", "mission01", "intel.svg"));
        expect(screen.find(".intel .heading").text()).toBe("Intel");
        expect(screen.find(".intel .label").text()).toBe("Sample ridge, north face");
        expect(screen.find(".leader").exists()).toBe(true);

        expect(screen.find(".arsenal .label").text()).toBe("New arsenal");
        expect(texts(screen, ".arsenal .unit-name")).toEqual(["Sample Tank", "Sample Scout Car"]);
        // A unit without an icon keeps its empty tile.
        expect(screen.findAll(".arsenal .thumb")).toHaveLength(2);
        expect(screen.findAll(".arsenal .thumb img").map((icon) => icon.attributes("src"))).toEqual([inPack("_shared", "unit.svg")]);

        // The mission's own description is still its content's, kept clear of the arsenal under it.
        expect(screen.find(".mission .text").text()).toContain("Start mission.");
        expect(screen.find(".mission").classes()).toContain("is-above-arsenal");
    });

    it("shows a line's own picture in the intel picture's place while that line is said", async () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);

        await button(screen, "Next line").trigger("click");
        expect(screen.find(".ui-speaker .name").text()).toBe("Sample Scout");
        expect(screen.find(".ui-speaker .face").attributes("src")).toBe(inPack("sample-campaign", "portraits", "scout.svg"));
        expect(screen.findAll(".ui-speaker .other")[1].classes()).toContain("is-speaking");
        expect(screen.find(".intel").attributes("style")).toContain(inPack("sample-campaign", "mission01", "ridge.svg"));
        expect(screen.find(".intel .label").exists()).toBe(false);

        await button(screen, "Next line").trigger("click");
        expect(screen.find(".ui-speaker .name").text()).toBe("Sample Engineer");
        expect(screen.find(".intel").attributes("style")).toContain(inPack("sample-campaign", "mission01", "intel.svg"));
        expect(screen.find(".intel .label").text()).toBe("Sample ridge, north face");
    });

    it("plays each line's sound bite as the line is shown, and stops it when the line changes", async () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);
        expect(sound.play.mock.calls.map(([url]) => url)).toEqual([LINE_1]);

        // The second line has no sound: the first is stopped and nothing is played.
        await button(screen, "Next line").trigger("click");
        expect(sound.play).toHaveBeenCalledTimes(1);
        expect(sound.stop).toHaveBeenCalledTimes(1);

        await button(screen, "Next line").trigger("click");
        expect(sound.play.mock.calls.map(([url]) => url)).toEqual([LINE_1, LINE_3]);

        // After the last line the conversation is over: its sound is stopped, and the first line is not said again.
        sound.stop.mockClear();
        await button(screen, "Next line").trigger("click");
        expect(sound.play.mock.calls.map(([url]) => url)).toEqual([LINE_1, LINE_3]);
        expect(sound.stop).toHaveBeenCalledTimes(1);
        expect(screen.find(".ui-speaker").exists()).toBe(false);
    });

    it("closes the conversation and stops the sound on SKIP BRIEFING, and keeps the rest", async () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);
        sound.stop.mockClear();

        await button(screen, "Skip briefing").trigger("click");

        expect(sound.stop).toHaveBeenCalledTimes(1);
        expect(sound.play).toHaveBeenCalledTimes(1);
        expect(screen.find(".ui-speaker").exists()).toBe(false);
        // Only the log is left of the hints.
        expect(screen.findAll(".hints .hint").map((hint) => hint.text().replace(/\s+/g, " "))).toEqual(["Log L"]);
        expect(texts(screen, ".objectives .row .text")).toHaveLength(2);
        expect(screen.find(".intel .label").text()).toBe("Sample ridge, north face");
        expect(screen.find(".arsenal").exists()).toBe(true);
        expect(campaignFlow.step).toBe("briefing");
        expect(button(screen, "Start mission").attributes("disabled")).toBeUndefined();
    });

    it("stops the sound when the screen is left", () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);
        sound.stop.mockClear();

        screen.unmount();
        shown = undefined;

        expect(sound.stop).toHaveBeenCalledTimes(1);
    });

    it("says the conversation in the lobby's language", async () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);

        i18n.global.locale.value = "fr";
        await flushPromises();

        expect(screen.find(".ui-speaker .name").text()).toBe("Commandant d'exemple");
        expect(screen.find(".ui-speaker .line").text()).toBe("Nous atterrissons à l'aube.");
        // The same line in another language is not a new line: its sound is not played again.
        expect(sound.play).toHaveBeenCalledTimes(1);
    });

    it("says the lines it is given in place of the pack's", () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen, { lines: [{ name: "Sample voice", line: "A line given to the screen." }] });

        expect(screen.find(".ui-speaker .line").text()).toBe("A line given to the screen.");
        expect(screen.find(".ui-speaker .face").exists()).toBe(false);
        expect(sound.play).not.toHaveBeenCalled();
    });

    it("puts a pack caption on the mission's own picture when the pack has no intel picture", () => {
        withPack((mission) => {
            mission.briefing!.intel = { caption: "Only a caption" };
        });
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);

        expect(screen.find(".intel").attributes("style")).toContain(`${MEDIA_URL}/mission01_image.png`);
        expect(screen.find(".intel .label").text()).toBe("Only a caption");
    });
});

describe("the briefing of a mission the pack has little or nothing for", () => {
    it("draws only the parts the pack has", () => {
        onShow("mission02", "briefing");
        const screen = show(BriefingScreen);

        expect(texts(screen, ".objectives .row .text")).toEqual(["Reach the far shore"]);
        expect(screen.find(".ui-speaker").exists()).toBe(false);
        expect(screen.find(".hints").exists()).toBe(false);
        expect(screen.find(".arsenal").exists()).toBe(false);
        // No intel in the pack and no picture in the content: nothing there, and no line to it.
        expect(screen.find(".intel").exists()).toBe(false);
        expect(screen.find(".leader").exists()).toBe(false);
        expect(screen.find(".mission").classes()).not.toContain("is-above-arsenal");
        expect(sound.play).not.toHaveBeenCalled();
    });

    it("draws as it does without a pack for a mission the pack does not cover", () => {
        onShow("tutorial", "briefing");
        const screen = show(BriefingScreen);

        expect(screen.find(".ui-speaker").exists()).toBe(false);
        expect(screen.find(".ui-objectives").exists()).toBe(false);
        expect(screen.find(".arsenal").exists()).toBe(false);
        expect(screen.find(".intel").exists()).toBe(false);
    });

    it("draws nothing of the pack's in unbranded mode, and the mission's own picture as before", () => {
        brandingLogic.setBrandedMode(false);
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);

        expect(screen.find(".ui-speaker").exists()).toBe(false);
        expect(screen.find(".ui-objectives").exists()).toBe(false);
        expect(screen.find(".arsenal").exists()).toBe(false);
        expect(screen.find(".intel").attributes("style")).toContain(`${MEDIA_URL}/mission01_image.png`);
        expect(screen.find(".intel .label").exists()).toBe(false);
        expect(sound.play).not.toHaveBeenCalled();
    });
});

describe("the debrief", () => {
    it("tells the pack's lines over the battle report, then goes on to the results", async () => {
        onShow("mission01", "debrief", "victory");
        const screen = show(DebriefScreen);
        await flushPromises();

        expect(campaignFlow.step).toBe("debrief");
        expect(screen.find(".ui-speaker .name").text()).toBe("Sample Commander");
        expect(screen.find(".ui-speaker .line").text()).toBe("The ridge is ours.");
        expect(screen.find(".ui-speaker .face").attributes("src")).toBe(inPack("_shared", "portrait-commander.svg"));
        expect(screen.find(".report").attributes("style")).toContain(inPack("sample-campaign", "mission01", "report.svg"));
        expect(screen.find(".report .heading").text()).toBe("Battle report");
        expect(screen.find(".report .label").text()).toBe("After the assault");
        expect(screen.find(".leader").exists()).toBe(true);
        expect(sound.play.mock.calls.map(([url]) => url)).toEqual([DEBRIEF_LINE_1]);

        // The battle report is tied to the site's mark only while the scene has one to be seen.
        marked.scene.mark = null;
        await flushPromises();
        expect(screen.find(".leader").exists()).toBe(false);
        expect(screen.find(".report").exists()).toBe(true);
        marked.scene.mark = { x: 0.5, y: 0.5, radius: 0.125 };
        await flushPromises();
        expect(screen.find(".leader").exists()).toBe(true);

        await screen.find(".next").trigger("click");
        expect(screen.find(".ui-speaker .line").text()).toBe("No one followed us.");
        expect(sound.stop).toHaveBeenCalledTimes(1);
        expect(campaignFlow.step).toBe("debrief");

        await screen.find(".next").trigger("click");
        expect(campaignFlow.step).toBe("results");
    });

    it("shows a line's own picture in the battle report's place while that line is said", async () => {
        withPack((mission) => {
            mission.debrief!.frames[0].picture = "bar://sample/frame.png";
        });
        onShow("mission01", "debrief", "victory");
        const screen = show(DebriefScreen);

        expect(screen.find(".report").attributes("style")).toContain("bar://sample/frame.png");
        expect(screen.find(".report .label").exists()).toBe(false);

        await screen.find(".next").trigger("click");
        expect(screen.find(".report").attributes("style")).toContain(inPack("sample-campaign", "mission01", "report.svg"));
    });

    it("stops the sound when the player skips to the results and the screen is left", async () => {
        onShow("mission01", "debrief", "victory");
        const screen = show(DebriefScreen);
        sound.stop.mockClear();

        await button(screen, "Skip to results").trigger("click");
        expect(campaignFlow.step).toBe("results");
        screen.unmount();
        shown = undefined;

        expect(sound.stop).toHaveBeenCalledTimes(1);
    });

    it("stays on a battle report with no lines until the player goes on", async () => {
        withPack((mission) => {
            mission.debrief!.frames = [];
        });
        onShow("mission01", "debrief", "victory");
        const screen = show(DebriefScreen);
        await flushPromises();

        expect(campaignFlow.step).toBe("debrief");
        expect(screen.find(".ui-speaker").exists()).toBe(false);
        expect(screen.find(".report .label").text()).toBe("After the assault");

        await screen.find(".next").trigger("click");
        expect(campaignFlow.step).toBe("results");
    });

    it("tells lines with no battle report", async () => {
        withPack((mission) => {
            mission.debrief!.battleReport = undefined;
        });
        onShow("mission01", "debrief", "victory");
        const screen = show(DebriefScreen);
        await flushPromises();

        expect(campaignFlow.step).toBe("debrief");
        expect(screen.find(".ui-speaker .line").text()).toBe("The ridge is ours.");
        expect(screen.find(".report").exists()).toBe(false);
        expect(screen.find(".leader").exists()).toBe(false);
    });

    it("goes straight on to the results for a mission the pack has no debrief for", async () => {
        onShow("mission02", "debrief", "victory");
        const screen = show(DebriefScreen);
        await flushPromises();

        expect(campaignFlow.step).toBe("results");
        expect(screen.text()).toBe("");
        expect(sound.play).not.toHaveBeenCalled();
    });
});

describe("the results", () => {
    it("shows what a victory adds to the codex, and no tip", () => {
        onShow("mission01", "results", "victory");
        const screen = show(ResultsScreen);

        expect(screen.find(".codex .label").text()).toBe("Codex");
        expect(texts(screen, ".codex .entry-name")).toEqual(["Sample Tank", "Sample ridge"]);
        expect(texts(screen, ".codex .entry-kicker")).toEqual(["Unit"]);
        expect(screen.findAll(".codex .thumb img").map((icon) => icon.attributes("src"))).toEqual([inPack("_shared", "unit.svg")]);
        // The game's objectives are not the pack's to give: the codex stands alone at the side.
        expect(screen.find(".ui-objectives").exists()).toBe(false);
        expect(screen.find(".tip").exists()).toBe(false);
    });

    it("shows the codex under the game's objectives when the result has them", () => {
        onShow("mission01", "results", "victory");
        const screen = show(ResultsScreen, { result: { objectives: [{ text: "Sample objective", status: "done" }] } });

        expect(texts(screen, ".side .ui-objectives .row .text")).toEqual(["Sample objective"]);
        expect(texts(screen, ".side .codex .entry-name")).toHaveLength(2);
    });

    it("shows the pack's tip after a defeat, and no codex", () => {
        onShow("mission01", "results", "failure");
        const screen = show(ResultsScreen);

        expect(screen.find(".tip .tip-lead").text()).toBe("Complete the mission to earn a rank.");
        expect(screen.find(".tip .tip-text").text()).toBe("Build radar before you advance.");
        expect(screen.find(".codex").exists()).toBe(false);
        expect(screen.find(".side").exists()).toBe(false);
    });

    it("shows neither for a mission the pack has no results for", () => {
        onShow("mission02", "results", "victory");
        expect(show(ResultsScreen).find(".side").exists()).toBe(false);
        shown?.unmount();

        onShow("mission02", "results", "failure");
        const screen = show(ResultsScreen);
        expect(screen.find(".tip").text()).toBe("Complete the mission to earn a rank.");
        expect(screen.find(".tip-text").exists()).toBe(false);
    });
});
