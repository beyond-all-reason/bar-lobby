// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The start screen over the scene. Its card says the mission is loading, why it could not start, and has the way
// back: none of that waits for the camera, however long the push-in takes, while the blur follows the push-in. The
// driver here is made up and reports what it is told to.

import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, nextTick, ref } from "vue";
import type { SingleplayerCampaign, SingleplayerContent } from "@shared/content/singleplayer";

vi.mock("@renderer/logic/branding", () => ({ brandingLogic: { backgroundPool: () => ["a.jpg", "b.jpg"], has: () => false, planetsBase: () => undefined, missions: () => undefined } }));
const launch = vi.hoisted(() => vi.fn());
vi.mock("@renderer/logic/singleplayer", () => ({
    singleplayerLogic: {
        campaignState: () => ({ available: ["m1", "m2"], completed: [], finished: false, removed: [] }),
        campaignCompleted: () => false,
        tutorialsOf: () => [],
        suspendedOf: () => undefined,
        launch,
        onMissionEnded: () => () => undefined,
    },
}));

const { campaignFlow, campaignFlowLogic, placement } = await import("@renderer/logic/campaign-flow");
const { resetScene, show } = await import("@renderer/logic/scene");
const { registerSceneDriver, resetSceneDriver } = await import("@renderer/logic/scene-driver");
const { singleplayerActions } = await import("@renderer/store/singleplayer.store");
const { default: StartMissionScreen } = await import("@renderer/components/campaign/StartMissionScreen.vue");
type SceneDriver = import("@renderer/logic/scene-driver").SceneDriver;
type SceneReport = import("@renderer/logic/scene-driver").SceneReport;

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

// The stage scales its screen to the window, which is not the screen's own.
const CampaignStage = defineComponent({
    setup:
        (_, { slots }) =>
        () =>
            h("div", slots.default?.()),
});

/** A driver whose camera is wherever the test says on its push-in. */
function fakeDriver() {
    const report = ref<SceneReport>({ to: null, phase: "arrived", approach: 1, travelling: false });
    const driver: SceneDriver = {
        usable: ref(true),
        ready: ref(true),
        report,
        show: (to) => void (report.value = { to: { ...to }, phase: "moving", approach: 0, travelling: false }),
        skip: () => undefined,
        sameBody: () => true,
        canvas: { render: () => null },
        canvasKey: ref<string | undefined>("one"),
    };
    const pushIn = (approach: number) => {
        report.value = { to: report.value.to, phase: approach >= 1 ? "arrived" : "moving", approach, travelling: false };
        return nextTick();
    };

    return { driver, pushIn };
}

let screen: ReturnType<typeof mount> | undefined;

/** The flow takes the start step, the scene sets off for it, and the screen is drawn from then. */
async function startMission(): Promise<ReturnType<typeof mount>> {
    campaignFlowLogic.start();
    show(placement.value);
    return drawScreen();
}

async function drawScreen() {
    screen = mount(StartMissionScreen, { global: { stubs: { CampaignStage } } });
    await flushPromises();
    return screen;
}

const button = (words: string) => screen!.findAll("button").find((found) => found.text() === words)!;

describe("the start screen", () => {
    beforeEach(async () => {
        resetSceneDriver();
        resetScene();
        await nextTick();
        launch.mockReset();
        singleplayerActions.clear();
        singleplayerActions.loaded(content);
        Object.assign(campaignFlow, { step: "briefing", campaign: { source: "official", rootId: "official", id: "line" }, tutorial: undefined, missionId: "m1", outcome: undefined });
    });

    afterEach(() => {
        screen?.unmount();
        screen = undefined;
    });

    describe("over a driver's camera", () => {
        let fake: ReturnType<typeof fakeDriver>;

        beforeEach(async () => {
            fake = fakeDriver();
            registerSceneDriver(fake.driver);
            await nextTick();
        });

        it("launches the mission and shows its card from the moment the camera sets off", async () => {
            launch.mockReturnValue(new Promise(() => {}));
            const shown = await startMission();

            expect(launch).toHaveBeenCalledTimes(1);
            expect(launch).toHaveBeenCalledWith("campaign", expect.objectContaining({ id: "line" }), "m1");
            expect(shown.find(".card").exists()).toBe(true);
            expect(shown.find(".card").text()).toContain("Loading mission");
        });

        it("keeps the same card as the camera pushes in and arrives, and launches once", async () => {
            const shown = await startMission();
            const card = shown.find(".card").element;

            for (const approach of [0.2, 0.6, 0.99, 1]) {
                await fake.pushIn(approach);
                expect(shown.find(".card").element).toBe(card);
            }
            expect(launch).toHaveBeenCalledTimes(1);
        });

        it("has the blur follow the push-in", async () => {
            const shown = await startMission();
            const blurred = () => shown.find(".start-mission").attributes("style");

            expect(shown.find(".start-mission").classes()).toContain("followed");
            expect(blurred()).toContain("--start-approach: 0");
            await fake.pushIn(0.4);
            expect(blurred()).toContain("--start-approach: 0.4");
            await fake.pushIn(1);
            expect(blurred()).toContain("--start-approach: 1");
        });

        it("says why the mission could not start while the camera is still pushing in", async () => {
            launch.mockResolvedValue("lobby.logic.singleplayer.launchFailures.noEngineAndGame");

            const shown = await startMission();
            await fake.pushIn(0.1);

            expect(shown.find(".card .warning").exists()).toBe(true);
            expect(shown.find(".card .warning").text()).not.toBe("");
        });

        it("has no way back on its card while the mission is launching, and nothing that reports a result", async () => {
            const shown = await startMission();
            await fake.pushIn(0.3);

            expect(shown.findAll(".card button")).toHaveLength(0);
        });

        it("goes back from the middle of the push-in once the mission could not start", async () => {
            launch.mockResolvedValue("lobby.logic.singleplayer.launchFailures.noEngineAndGame");
            await startMission();
            await fake.pushIn(0.3);

            expect(screen!.findAll(".card button")).toHaveLength(1);
            await button("Back").trigger("click");

            expect(campaignFlow.step).toBe("overview");
            expect(launch).toHaveBeenCalledTimes(1);
        });
    });

    describe("over still pictures", () => {
        it("launches the mission and has its card, with the blur timed and not followed", async () => {
            const shown = await startMission();

            expect(launch).toHaveBeenCalledTimes(1);
            expect(shown.find(".card").exists()).toBe(true);
            expect(shown.find(".start-mission").classes()).not.toContain("followed");
            expect(shown.find(".start-mission").attributes("style")).toBeUndefined();
        });

        it("says the mission is in progress once its game has loaded, also when it is left and come back to, and launches nothing then", async () => {
            let loaded!: () => void;
            launch.mockReturnValueOnce(new Promise<void>((resolve) => (loaded = resolve)));
            await startMission();
            expect(screen!.find(".card .title").text()).toBe("Loading mission");

            loaded();
            await flushPromises();
            expect(screen!.find(".card .title").text()).toBe("Mission in progress");

            screen!.unmount();
            const shown = await drawScreen();
            expect(shown.find(".card .title").text()).toBe("Mission in progress");
            expect(launch).toHaveBeenCalledTimes(1);
            expect(shown.find(".card .warning").exists()).toBe(false);
        });

        it("still says why the mission could not start when it is come back to, until it is started again", async () => {
            launch.mockResolvedValueOnce("lobby.logic.singleplayer.launchFailures.noEngineAndGame");
            await startMission();
            screen!.unmount();
            await drawScreen();
            expect(screen!.find(".card .warning").exists()).toBe(true);
            expect(screen!.find(".card .title").text()).toBe("Loading mission");

            await button("Back").trigger("click");
            screen!.unmount();
            const shown = await startMission();
            expect(launch).toHaveBeenCalledTimes(2);
            expect(shown.find(".card .warning").exists()).toBe(false);
        });

        it("says nothing of an earlier launch that fails after a later one was made", async () => {
            let fail!: (failure: string) => void;
            launch.mockReturnValueOnce(new Promise((resolve) => (fail = resolve)));
            await startMission();
            campaignFlowLogic.back();
            screen!.unmount();
            const shown = await startMission();
            fail("lobby.logic.singleplayer.launchFailures.launchFailed");
            await flushPromises();

            expect(shown.find(".card .warning").exists()).toBe(false);
        });
    });
});
