// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// What a player can do with the conversation of a briefing and a debrief: the keys, the hints that name them, the
// end of the conversation, the log, and the log that is left once the conversation is over. The lines are the run
// sheets of the tiny pack in tests/fixtures/branding-pack, read as main reads it: mission01's briefing has three
// lines by three speakers, its debrief two. No sound is made and no key is a real one: each is sent to the page as
// the browser would send it.

import path from "path";
import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { defineComponent, h, type Component } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { readMissionPresentations } from "@main/config/mission-presentation";
import type { Info } from "@main/services/info.service";
import { toBarUrl } from "@shared/bar-url";
import type { SingleplayerCampaign, SingleplayerContent } from "@shared/content/singleplayer";
import type { MissionPresentations } from "@shared/mission-presentation";
import { sampleCampaign } from "./sample-campaign";

// The scene marks no place here: what stands beside a place's mark is not what is tested.
vi.mock("@renderer/logic/scene", () => ({ LANDING: "landing", setContentPictures: () => undefined, scene: { mark: null } }));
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
const { default: MissionOverviewScreen } = await import("@renderer/components/campaign/MissionOverviewScreen.vue");
const { default: TutorialPlanetScreen } = await import("@renderer/components/campaign/TutorialPlanetScreen.vue");
const { default: DebriefScreen } = await import("@renderer/components/campaign/DebriefScreen.vue");

const PACK = path.resolve(__dirname, "../../fixtures/branding-pack");
const inPack = (...steps: string[]) => toBarUrl(path.join(PACK, "missions", ...steps));
const read = readMissionPresentations(PACK, { info: () => undefined, warn: () => undefined }) as MissionPresentations;

// A sound for the first line of mission01's briefing and of its debrief. No file is behind them: nothing plays one.
const LINE_1 = "bar://sample/line-01.ogg";
const DEBRIEF_LINE_1 = "bar://sample/debrief-01.ogg";

// The pack's material, with whatever a test changes in its own copy of mission01.
function withPack(change?: (mission: MissionPresentations[string]["missions"][string]) => void) {
    const missions = structuredClone(read);
    const mission = missions["sample-campaign"].missions.mission01;
    mission.briefing!.frames[0].sound = LINE_1;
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
// The frame's stand-in has a field to type in, as the client has around the screens.
const CampaignFrame = defineComponent({
    props: { small: String, large: String, leaveLabel: String },
    setup:
        (_, { slots }) =>
        () =>
            h("div", [slots.default?.(), slots.above?.(), slots.action?.(), slots.below?.(), h("input", { class: "field" })]),
});

const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/:all(.*)", component: defineComponent({ render: () => h("div") }) }] });

let campaign: SingleplayerCampaign;
let shown: ReturnType<typeof mount> | undefined;
type Screen = ReturnType<typeof mount>;

// On the page, so a part of it can have the focus.
function show(screen: Component, props: Record<string, unknown> = {}) {
    shown = mount(screen, { props, attachTo: document.body, global: { plugins: [router], stubs: { CampaignStage, CampaignFrame } } });
    return shown;
}

function onShow(missionId: string, step: "briefing" | "debrief", outcome?: "victory") {
    Object.assign(campaignFlow, { step, campaign: { source: campaign.source, rootId: campaign.rootId, id: campaign.id }, tutorial: undefined, missionId, outcome });
}

const KEYS: Record<string, KeyboardEventInit> = {
    Space: { key: " ", code: "Space" },
    B: { key: "b", code: "KeyB" },
    L: { key: "l", code: "KeyL" },
    Escape: { key: "Escape", code: "Escape" },
};

// A key going down, sent to what has the focus as the browser sends it. Gives the event, to see whether it was taken.
async function press(name: keyof typeof KEYS) {
    const event = new KeyboardEvent("keydown", { ...KEYS[name], bubbles: true, cancelable: true });
    (document.activeElement ?? document.body).dispatchEvent(event);
    await flushPromises();
    return event;
}

const hint = (screen: Screen, words: string) => screen.findAll(".hints .hint").find((found) => found.text().startsWith(words))!;
// The hints on screen, each as its words and its key.
const hints = (screen: Screen) => screen.findAll(".hints .hint").map((found) => found.text().replace(/\s+/g, " "));
const speaker = (screen: Screen) => ({ name: screen.find(".ui-speaker .name").text(), line: screen.find(".ui-speaker .line").text(), portrait: screen.find(".ui-speaker .face").attributes("src") });
// The log's entries, each as who said it and what.
const logged = (screen: Screen) => screen.findAll(".log .entry").map((entry) => [entry.find(".who").text(), entry.find(".what").text()]);

const COMMANDER = { name: "Sample Commander", line: "We land at dawn.", portrait: inPack("_shared", "portrait-commander.svg") };
const SCOUT = { name: "Sample Scout", line: "The ridge is clear.", portrait: inPack("sample-campaign", "portraits", "scout.svg") };
const ENGINEER = { name: "Sample Engineer", line: "Then we hold it.", portrait: inPack("sample-campaign", "mission01", "engineer.svg") };
// The briefing's whole conversation, as the log lists it.
const EVERY_LINE = [COMMANDER, SCOUT, ENGINEER].map(({ name, line }) => [name, line]);

beforeEach(() => {
    campaign = sampleCampaign();
    singleplayerActions.clear();
    singleplayerActions.loaded({ campaigns: [campaign], scenarios: [], tutorials: [], problems: [] } as SingleplayerContent);
    i18n.global.locale.value = "en";
    brandingLogic.setBrandedMode(true);
    withPack();
    sound.play.mockClear();
    sound.stop.mockClear();
});

afterEach(() => {
    shown?.unmount();
    shown = undefined;
});

describe("the briefing's conversation", () => {
    it("names each key beside what it does", () => {
        onShow("mission01", "briefing");

        expect(hints(show(BriefingScreen))).toEqual(["Next line Space", "Skip briefing B", "Log L"]);
    });

    it("shows the next line on Space, with the name and the portrait of whoever speaks it", async () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);
        expect(speaker(screen)).toEqual(COMMANDER);

        const first = await press("Space");
        expect(speaker(screen)).toEqual(SCOUT);
        expect(screen.findAll(".ui-speaker .other").map((other) => other.classes().includes("is-speaking"))).toEqual([false, true, false]);
        // The key is the screen's: nothing else acts on it.
        expect(first.defaultPrevented).toBe(true);

        await press("Space");
        expect(speaker(screen)).toEqual(ENGINEER);
        expect(screen.findAll(".ui-speaker .other").map((other) => other.classes().includes("is-speaking"))).toEqual([false, false, true]);
    });

    it("shows the next line by itself a moment after a sound ends, waiting for an open log to close, but not once the player has moved on", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        onTestFinished(() => void vi.useRealTimers());
        withPack((mission) => {
            mission.briefing!.frames[1].sound = "bar://sample/line-02.ogg";
        });
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);
        const heardOut = async () => {
            sound.play.mock.lastCall![1]();
            await vi.runAllTimersAsync();
        };

        await press("L");
        await heardOut();
        expect(speaker(screen)).toEqual(COMMANDER);

        // The sound ends once: closing the log is what lets the next line come.
        await press("L");
        await vi.runAllTimersAsync();
        expect(speaker(screen)).toEqual(SCOUT);

        // Moved on during the pause: the pause is over with the line.
        sound.play.mock.lastCall![1]();
        await press("Space");
        await vi.runAllTimersAsync();
        expect(speaker(screen)).toEqual(ENGINEER);
    });

    it("does on a click of NEXT LINE what Space does", async () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);

        await hint(screen, "Next line").trigger("click");
        expect(speaker(screen)).toEqual(SCOUT);

        // The hint keeps the focus once clicked: Space is still one line, not the key's and the button's both.
        (hint(screen, "Next line").element as HTMLElement).focus();
        const event = await press("Space");
        expect(speaker(screen)).toEqual(ENGINEER);
        expect(event.defaultPrevented).toBe(true);
    });

    it("ends the conversation after the last line: the speaker and the hints for it go, the sound stops, the rest stays", async () => {
        withPack((mission) => {
            mission.briefing!.frames[2].sound = "bar://sample/line-03.ogg";
        });
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);
        await press("Space");
        await press("Space");
        expect(sound.play.mock.calls.map(([url]) => url)).toEqual([LINE_1, "bar://sample/line-03.ogg"]);
        sound.stop.mockClear();

        await press("Space");

        expect(screen.find(".ui-speaker").exists()).toBe(false);
        // Nothing is left to step through or skip: the log is the one hint that stays.
        expect(hints(screen)).toEqual(["Log L"]);
        expect(sound.stop).toHaveBeenCalledTimes(1);
        // The first line is not said again.
        expect(sound.play).toHaveBeenCalledTimes(2);
        expect(screen.findAll(".objectives .row .text")).toHaveLength(2);
        expect(screen.find(".intel .label").text()).toBe("Sample ridge, north face");
        expect(screen.find(".arsenal").exists()).toBe(true);
        expect(campaignFlow.step).toBe("briefing");

        // With their hints gone, Space and B are nobody's.
        for (const key of ["Space", "B"] as const) expect((await press(key)).defaultPrevented).toBe(false);
        expect(screen.find(".ui-speaker").exists()).toBe(false);
        expect(screen.find(".log").exists()).toBe(false);
        expect(sound.play).toHaveBeenCalledTimes(2);
    });

    it("keeps the log after the last line, with every line, and does not say the conversation again", async () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);
        await press("Space");
        await press("Space");
        await press("Space");
        expect(screen.find(".ui-speaker").exists()).toBe(false);
        sound.play.mockClear();

        expect((await press("L")).defaultPrevented).toBe(true);
        expect(logged(screen)).toEqual(EVERY_LINE);
        expect(hints(screen)).toEqual(["Log L"]);
        // Neither key starts anything while the log is read.
        for (const key of ["Space", "B"] as const) expect((await press(key)).defaultPrevented).toBe(false);

        // Closed and opened again by each way there is, the conversation stays over.
        await press("L");
        expect(screen.find(".log").exists()).toBe(false);
        await hint(screen, "Log").trigger("click");
        expect(logged(screen)).toEqual(EVERY_LINE);
        expect((await press("Escape")).defaultPrevented).toBe(true);
        expect(screen.find(".log").exists()).toBe(false);

        expect(hints(screen)).toEqual(["Log L"]);
        expect(screen.find(".ui-speaker").exists()).toBe(false);
        expect(sound.play).not.toHaveBeenCalled();
        expect(campaignFlow.step).toBe("briefing");
    });

    it("skips the conversation on B, stopping the sound bite, and keeps the rest", async () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);
        expect(sound.play.mock.calls.map(([url]) => url)).toEqual([LINE_1]);
        sound.stop.mockClear();

        const event = await press("B");

        expect(event.defaultPrevented).toBe(true);
        expect(sound.stop).toHaveBeenCalledTimes(1);
        expect(sound.play).toHaveBeenCalledTimes(1);
        expect(screen.find(".ui-speaker").exists()).toBe(false);
        expect(hints(screen)).toEqual(["Log L"]);
        expect(screen.find(".arsenal").exists()).toBe(true);
        expect(campaignFlow.step).toBe("briefing");
    });

    it("opens the log on L with the lines shown so far, in order, each under its speaker's name, and closes it on L", async () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);
        await press("Space");

        const opened = await press("L");
        expect(opened.defaultPrevented).toBe(true);
        expect(screen.find(".log .ui-panel").exists()).toBe(true);
        expect(logged(screen)).toEqual([
            [COMMANDER.name, COMMANDER.line],
            [SCOUT.name, SCOUT.line],
        ]);
        // The list is what scrolls, and has the keyboard so the arrow keys scroll it.
        expect(document.activeElement).toBe(screen.find(".log .entries").element);

        await press("L");
        expect(screen.find(".log").exists()).toBe(false);
        // The line being said has not moved.
        expect(speaker(screen)).toEqual(SCOUT);
    });

    it("lists every line once the last has been reached", async () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);
        await press("Space");
        await press("Space");

        await hint(screen, "Log").trigger("click");

        expect(logged(screen)).toEqual([COMMANDER, SCOUT, ENGINEER].map(({ name, line }) => [name, line]));
    });

    it("closes the log on Escape, which goes no further, and leaves Escape alone when the log is closed", async () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);
        // The client's own Escape, listening after the screen.
        const beyond = vi.fn();
        window.addEventListener("keydown", beyond);

        await press("L");
        const closing = await press("Escape");
        expect(screen.find(".log").exists()).toBe(false);
        expect(closing.defaultPrevented).toBe(true);
        expect(beyond).not.toHaveBeenCalled();

        const passing = await press("Escape");
        expect(passing.defaultPrevented).toBe(false);
        expect(beyond).toHaveBeenCalledTimes(1);
        expect(speaker(screen)).toEqual(COMMANDER);
        window.removeEventListener("keydown", beyond);
    });

    it("closes the log on its own close hint and on a click off the panel", async () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);

        await press("L");
        expect(screen.find(".log .head .hint").text().replace(/\s+/g, " ")).toBe("Close Esc");
        await screen.find(".log .head .hint").trigger("click");
        expect(screen.find(".log").exists()).toBe(false);

        await press("L");
        await screen.find(".log .away").trigger("click");
        expect(screen.find(".log").exists()).toBe(false);
    });

    it("holds the conversation while the log is open: only LOG is hinted, and Space and B do nothing", async () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);

        await press("L");
        expect(hints(screen)).toEqual(["Log L"]);

        const space = await press("Space");
        const skip = await press("B");
        expect(space.defaultPrevented).toBe(false);
        expect(skip.defaultPrevented).toBe(false);
        expect(logged(screen)).toHaveLength(1);

        await press("L");
        expect(hints(screen)).toEqual(["Next line Space", "Skip briefing B", "Log L"]);
        expect(speaker(screen)).toEqual(COMMANDER);
    });

    it("does nothing on its keys while a text field has the focus", async () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);
        (screen.find(".field").element as HTMLElement).focus();

        for (const key of ["Space", "B", "L"] as const) expect((await press(key)).defaultPrevented).toBe(false);

        expect(speaker(screen)).toEqual(COMMANDER);
        expect(screen.find(".log").exists()).toBe(false);
        expect(hints(screen)).toHaveLength(3);
    });

    it("does nothing on its keys once another screen is the one on show", async () => {
        onShow("mission01", "briefing");
        show(BriefingScreen).unmount();
        shown = undefined;
        sound.play.mockClear();

        for (const key of ["Space", "B", "L"] as const) expect((await press(key)).defaultPrevented).toBe(false);

        expect(sound.play).not.toHaveBeenCalled();
    });

    it("says another mission's conversation from its first line, with the log closed and empty of the last one's", async () => {
        onShow("mission01", "briefing");
        const screen = show(BriefingScreen);
        await press("Space");
        await press("L");
        expect(logged(screen)).toHaveLength(2);

        // mission02 has no conversation: the hints and the log go with the speaker.
        campaignFlow.missionId = "mission02";
        await flushPromises();
        expect(screen.find(".ui-speaker").exists()).toBe(false);
        expect(screen.find(".hints").exists()).toBe(false);
        expect(screen.find(".log").exists()).toBe(false);

        campaignFlow.missionId = "mission01";
        await flushPromises();
        expect(speaker(screen)).toEqual(COMMANDER);
        expect(screen.find(".log").exists()).toBe(false);
        await press("L");
        expect(logged(screen)).toEqual([[COMMANDER.name, COMMANDER.line]]);
    });

    it("has no hints and takes no keys for a mission with no conversation", async () => {
        onShow("mission02", "briefing");
        const screen = show(BriefingScreen);

        expect(screen.find(".hints").exists()).toBe(false);
        for (const key of ["Space", "B", "L"] as const) expect((await press(key)).defaultPrevented).toBe(false);
        expect(screen.find(".log").exists()).toBe(false);
    });
});

describe("the debrief's conversation", () => {
    const WON = { name: "Sample Commander", line: "The ridge is ours.", portrait: inPack("_shared", "portrait-commander.svg") };
    const CLEAR = { name: "Sample Scout", line: "No one followed us.", portrait: inPack("sample-campaign", "portraits", "scout.svg") };

    it("names each key beside what it does", () => {
        onShow("mission01", "debrief", "victory");

        expect(hints(show(DebriefScreen))).toEqual(["Next line Space", "Skip to results B", "Log L"]);
    });

    it("shows the next line on Space with its speaker, and goes on to the results after the last", async () => {
        onShow("mission01", "debrief", "victory");
        const screen = show(DebriefScreen);
        await flushPromises();
        expect(speaker(screen)).toEqual(WON);
        expect(sound.play.mock.calls.map(([url]) => url)).toEqual([DEBRIEF_LINE_1]);

        const event = await press("Space");
        expect(event.defaultPrevented).toBe(true);
        expect(speaker(screen)).toEqual(CLEAR);
        expect(sound.stop).toHaveBeenCalledTimes(1);
        expect(campaignFlow.step).toBe("debrief");

        await press("Space");
        expect(campaignFlow.step).toBe("results");
    });

    it("shows the next line by itself after a sound that ended with the log open, once the log is closed", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        onTestFinished(() => void vi.useRealTimers());
        onShow("mission01", "debrief", "victory");
        const screen = show(DebriefScreen);

        await press("L");
        sound.play.mock.lastCall![1]();
        await vi.runAllTimersAsync();
        expect(speaker(screen)).toEqual(WON);

        await press("L");
        await vi.runAllTimersAsync();
        expect(speaker(screen)).toEqual(CLEAR);
    });

    it("counts Space once when the click-anywhere button has the focus", async () => {
        onShow("mission01", "debrief", "victory");
        const screen = show(DebriefScreen);
        await screen.find(".next").trigger("click");
        expect(speaker(screen)).toEqual(CLEAR);
        (screen.find(".next").element as HTMLElement).focus();

        // Taken by the screen, the key does not also press the button it is on.
        expect((await press("Space")).defaultPrevented).toBe(true);
        expect(campaignFlow.step).toBe("results");
    });

    it("skips to the results on B, and on a click of its hint", async () => {
        onShow("mission01", "debrief", "victory");
        show(DebriefScreen);
        expect((await press("B")).defaultPrevented).toBe(true);
        expect(campaignFlow.step).toBe("results");
        shown!.unmount();

        onShow("mission01", "debrief", "victory");
        const screen = show(DebriefScreen);
        await hint(screen, "Skip to results").trigger("click");
        expect(campaignFlow.step).toBe("results");
    });

    it("opens the log on L with the lines shown so far, holds the conversation, and closes it on L or Escape", async () => {
        onShow("mission01", "debrief", "victory");
        const screen = show(DebriefScreen);
        await press("Space");

        await press("L");
        expect(logged(screen)).toEqual([
            [WON.name, WON.line],
            [CLEAR.name, CLEAR.line],
        ]);
        expect(hints(screen)).toEqual(["Log L"]);
        // Neither key moves on while the log is read.
        await press("Space");
        await press("B");
        expect(campaignFlow.step).toBe("debrief");

        expect((await press("Escape")).defaultPrevented).toBe(true);
        expect(screen.find(".log").exists()).toBe(false);

        await hint(screen, "Log").trigger("click");
        expect(screen.find(".log").exists()).toBe(true);
        await press("L");
        expect(screen.find(".log").exists()).toBe(false);
        expect(campaignFlow.step).toBe("debrief");
    });

    it("has no log for a battle report with no lines, and goes on to the results on Space", async () => {
        withPack((mission) => {
            mission.debrief!.frames = [];
        });
        onShow("mission01", "debrief", "victory");
        const screen = show(DebriefScreen);
        await flushPromises();

        expect(hints(screen)).toEqual(["Next line Space", "Skip to results B"]);
        expect((await press("L")).defaultPrevented).toBe(false);
        expect(screen.find(".log").exists()).toBe(false);

        await press("Space");
        expect(campaignFlow.step).toBe("results");
    });

    it("does nothing on its keys while a text field has the focus", async () => {
        onShow("mission01", "debrief", "victory");
        const screen = show(DebriefScreen);
        const field = document.createElement("input");
        document.body.append(field);
        field.focus();

        for (const key of ["Space", "B", "L"] as const) expect((await press(key)).defaultPrevented).toBe(false);

        expect(speaker(screen)).toEqual(WON);
        expect(campaignFlow.step).toBe("debrief");
        field.remove();
    });
});

describe("Escape, which the hint beside the way out of a screen names", () => {
    // With the real frame, whose key it is.
    function showFramed(screen: Component, props: Record<string, unknown> = {}) {
        shown = mount(screen, { props, attachTo: document.body, global: { plugins: [router], stubs: { CampaignStage } } });
        return shown;
    }

    it("leaves the campaign from a mission's overview, and goes no further", async () => {
        onShow("mission01", "briefing");
        campaignFlow.step = "overview";
        showFramed(MissionOverviewScreen, { campaign });

        expect((await press("Escape")).defaultPrevented).toBe(true);
        expect(campaignFlow.step).toBe("select");
    });

    it("closes the log of a briefing first, and then leaves the campaign", async () => {
        onShow("mission01", "briefing");
        const screen = showFramed(BriefingScreen);
        await press("L");
        expect(screen.find(".log").exists()).toBe(true);

        await press("Escape");
        expect(screen.find(".log").exists()).toBe(false);
        expect(campaignFlow.step).toBe("briefing");

        await press("Escape");
        expect(campaignFlow.step).toBe("select");
    });

    it("goes from a tutorial mission's briefing to its planet, and from there to campaign select", async () => {
        Object.assign(campaignFlow, { step: "briefing", campaign: undefined, tutorial: { source: "official", rootId: "official" }, missionId: undefined });
        showFramed(BriefingScreen);
        await press("Escape");
        expect(campaignFlow.step).toBe("hub");
        shown!.unmount();

        showFramed(TutorialPlanetScreen);
        await press("Escape");
        expect(campaignFlow.step).toBe("select");
    });
});
