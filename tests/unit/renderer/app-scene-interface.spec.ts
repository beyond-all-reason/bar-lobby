// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The client's own interface over the scene: the top corners, the bottom bar and the version that stands on it. On a
// trip out to a mission the top is kept back while the trip's faster-than-light is in the way, and comes in as it
// clears with the camera still settling in. Leaving the campaign is never kept back: what the player goes back to is
// up at once, and the camera comes home behind it. Past campaign select Settings alone is left of the top. The driver
// here is made up and reports what it is told to.

import { shallowMount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import type { SingleplayerCampaign, SingleplayerContent } from "@shared/content/singleplayer";

Object.defineProperty(window, "barNavigation", { value: { onNavigateTo: vi.fn() }, writable: true });

vi.mock("@renderer/store/settings.store", () => ({ settingsStore: { isInitialized: true, skipIntro: true, devMode: false } }));
vi.mock("@renderer/store/infos.store", () => ({ infosStore: { lobby: { version: "1.2.3" } } }));
vi.mock("@renderer/store/battle.store", () => ({ battleStore: { isLobbyOpened: false, isSelectingGameMode: false } }));
vi.mock("@renderer/store/me.store", () => ({ me: {} }));
vi.mock("@renderer/store/connection.store", () => ({ connectionStore: { isAuthenticated: true, isConnected: true, isReconnecting: false } }));
vi.mock("@renderer/store/tachyon.store", () => ({ tachyonStore: {} }));
vi.mock("@renderer/utils/play-random-music", () => ({ playRandomMusic: vi.fn() }));
vi.mock("@renderer/composables/useGlobalKeybindings", () => ({ useGlobalKeybindings: vi.fn() }));
vi.mock("@renderer/logic/branding", () => ({ brandingLogic: { backgroundPool: () => ["a.jpg", "b.jpg"], has: () => false, planetsBase: () => undefined, missions: () => undefined } }));
vi.mock("@renderer/logic/singleplayer", () => ({
    singleplayerLogic: {
        campaignState: () => ({ available: ["m1", "m2"], completed: [], finished: false, removed: [] }),
        campaignCompleted: () => false,
        campaignStarted: () => false,
        startCampaign: async () => undefined,
        tutorialsOf: () => [],
        suspendedOf: () => undefined,
        onMissionEnded: () => () => undefined,
    },
}));

// The router is stood in for: the test goes to a route by handing the client what the router would after a change.
type Meta = { scene?: "home" | "campaign"; hideBottomBar?: boolean; empty?: boolean };
const routing = vi.hoisted(() => ({ arrived: undefined as undefined | ((to: { fullPath: string; meta: Meta }) => void) }));
vi.mock("vue-router", () => ({
    useRouter: () => ({
        currentRoute: { value: { meta: { scene: "home" } } },
        push: vi.fn(),
        beforeEach: vi.fn(),
        afterEach: (hook: typeof routing.arrived) => (routing.arrived = hook),
    }),
}));
vi.mock("@renderer/router", () => ({ router: { push: vi.fn() } }));

const { default: App } = await import("@renderer/App.vue");
const { campaignFlow, campaignFlowLogic, placement } = await import("@renderer/logic/campaign-flow");
const { LANDING, resetScene, scene, show } = await import("@renderer/logic/scene");
const { registerSceneDriver, resetSceneDriver } = await import("@renderer/logic/scene-driver");
const { singleplayerActions } = await import("@renderer/store/singleplayer.store");
type CampaignStep = import("@renderer/logic/campaign-flow").CampaignStep;
type SceneDriver = import("@renderer/logic/scene-driver").SceneDriver;
type SceneReport = import("@renderer/logic/scene-driver").SceneReport;

// A campaign on a planet of its own, and one whose missions are on the home planet.
const campaignOf = (id: string) =>
    ({
        kind: "campaign",
        source: "official",
        rootId: "official",
        id,
        language: {},
        config: {},
        missions: ["m1", "m2"].map((mission) => ({ id: mission, language: {}, manifest: { titleKey: "t", descriptionKey: "d" } })),
    }) as unknown as SingleplayerCampaign;
const far = campaignOf("line");
const near = campaignOf("home");
const content = { campaigns: [far, near], scenarios: [], tutorials: [], problems: [] } as unknown as SingleplayerContent;

const home = { shot: LANDING, body: "home" };
const mission = { shot: "overview", body: "line", site: "m1" };
const CAMPAIGN_ROUTE = { scene: "campaign", hideBottomBar: true } as const;

/** A driver that sets off for wherever it is asked to go: through faster-than-light when that is on another body. */
function fakeDriver() {
    const report = ref<SceneReport>({ to: null, phase: "arrived", approach: 1, travelling: false });
    const driver: SceneDriver = {
        usable: ref(true),
        ready: ref(true),
        report,
        show(to, how) {
            const trip = !how?.cut && !!report.value.to && report.value.to.body !== to.body;
            report.value = how?.cut ? { to: { ...to }, phase: "arrived", approach: 1, travelling: false } : { to: { ...to }, phase: "moving", approach: 0, travelling: trip };
        },
        skip: () => undefined,
        sameBody: (a, b) => a?.body === b?.body,
        canvas: { render: () => null },
        canvasKey: ref<string | undefined>("one"),
    };
    const camera = (phase: SceneReport["phase"], travelling = false) => {
        report.value = { to: report.value.to, phase, approach: phase === "arrived" ? 1 : 0.5, travelling };
        return nextTick();
    };

    return { driver, camera };
}

let app: ReturnType<typeof shallowMount> | undefined;

async function open(): Promise<void> {
    app = shallowMount(App, { global: { stubs: ["RouterView", "Transition", "Suspense", "KeepAlive"] } });
    // Past the first-run setup, to the client itself.
    app.findComponent({ name: "InitialSetup" }).vm.$emit("complete");
    await nextTick();
}

async function goTo(fullPath: string, meta: Meta): Promise<void> {
    routing.arrived!({ fullPath, meta });
    await nextTick();
}

/** Take a step of the campaign's flow and place the scene where it stands, as the campaign's view does. */
async function step(take: () => void): Promise<void> {
    take();
    show(placement.value);
    await nextTick();
}

const topHidden = () => app!.findComponent({ name: "NavBar" }).props("hidden") as boolean;
/** Whether the top is put away but for Settings, alone in its corner. */
const settingsAlone = () => app!.findComponent({ name: "NavBar" }).props("settingsOnly") as boolean;
// The bottom bar and the version fade by a class of their own, each over the bars' time; neither is taken off the page.
const bottomBarHidden = () => app!.findComponent({ name: "BottomBar" }).classes().includes("hidden");
const versionHidden = () => app!.find(".lobby-version").classes().includes("hidden");
/** Whether each is hidden: the top, the bottom bar, the version. */
const hidden = () => [topHidden(), bottomBarHidden(), versionHidden()];

describe("the client's interface over the scene", () => {
    beforeEach(async () => {
        resetSceneDriver();
        resetScene();
        await nextTick();
        singleplayerActions.clear();
        singleplayerActions.loaded(content);
        Object.assign(campaignFlow, { step: "select", campaign: undefined, tutorial: undefined, missionId: undefined, outcome: undefined, missionTimeMs: undefined });
    });

    afterEach(() => {
        app?.unmount();
        app = undefined;
    });

    describe("over a driver's camera", () => {
        let fake: ReturnType<typeof fakeDriver>;

        beforeEach(async () => {
            fake = fakeDriver();
            registerSceneDriver(fake.driver);
            await nextTick();
            await open();
            await goTo("/play/menu", { scene: "home" });
        });

        /** In the campaign, with the camera at rest over a mission on another planet. */
        async function inCampaign(): Promise<void> {
            await goTo("/play/campaign", CAMPAIGN_ROUTE);
            await step(() => campaignFlowLogic.open(far));
            await fake.camera("arrived");
        }

        it("has the home screen's bars and the version up at rest", () => {
            expect(scene.to).toEqual(home);
            expect(hidden()).toEqual([false, false, false]);
            expect(settingsAlone()).toBe(false);
        });

        describe("on a trip out to a mission on another planet", () => {
            it("keeps the top back over faster-than-light, and brings Settings in as that clears", async () => {
                await goTo("/play/campaign", CAMPAIGN_ROUTE);
                expect(hidden()).toEqual([false, true, true]);

                await step(() => campaignFlowLogic.open(far));

                expect(scene.to).toEqual(mission);
                expect(scene.travelling).toBe(true);
                expect(hidden()).toEqual([true, true, true]);

                // Out of faster-than-light, the camera still settling in.
                await fake.camera("arriving");
                expect(scene.phase).toBe("arriving");
                expect(hidden()).toEqual([false, true, true]);
                expect(settingsAlone()).toBe(true);
            });

            it("does not show Settings before the trip sets off, when the campaign is come back to part-way", async () => {
                // The flow is already on a mission when its route is opened, as from Continue on the main menu. The
                // campaign's view has not placed the scene yet.
                campaignFlowLogic.open(far);
                await goTo("/play/campaign", CAMPAIGN_ROUTE);

                expect(scene.to).toEqual(home);
                expect(topHidden()).toBe(true);
            });
        });

        describe("leaving the campaign", () => {
            it("for the home screen from another planet: all of it at once, over faster-than-light", async () => {
                await inCampaign();

                await goTo("/play/menu", { scene: "home" });

                expect(scene.to).toEqual(home);
                expect(scene.travelling).toBe(true);
                expect(hidden()).toEqual([false, false, false]);
                expect(settingsAlone()).toBe(false);

                // Nothing changes as the effect clears and the camera comes home behind it.
                await fake.camera("arriving");
                expect(hidden()).toEqual([false, false, false]);
                await fake.camera("arrived");
                expect(hidden()).toEqual([false, false, false]);
            });

            it("for the home screen from the home planet: all of it at once, the camera still moving", async () => {
                await goTo("/play/campaign", CAMPAIGN_ROUTE);
                await step(() => campaignFlowLogic.open(near));
                await fake.camera("moving");

                await goTo("/play/menu", { scene: "home" });

                expect(scene.phase).toBe("moving");
                expect(scene.travelling).toBe(false);
                expect(hidden()).toEqual([false, false, false]);
            });

            it("for campaign select from another planet: the whole top at once, over faster-than-light", async () => {
                await inCampaign();
                expect(topHidden()).toBe(false);
                expect(settingsAlone()).toBe(true);

                await step(() => campaignFlowLogic.toSelect());

                expect(scene.to).toEqual(home);
                expect(scene.travelling).toBe(true);
                expect(topHidden()).toBe(false);
                expect(settingsAlone()).toBe(false);
                // The campaign's route has no bottom bar, and so no version standing on it.
                expect([bottomBarHidden(), versionHidden()]).toEqual([true, true]);
            });

            it("in the middle of the trip out: the top is back at once", async () => {
                await goTo("/play/campaign", CAMPAIGN_ROUTE);
                await step(() => campaignFlowLogic.open(far));
                expect(topHidden()).toBe(true);

                await step(() => campaignFlowLogic.toSelect());

                expect(scene.travelling).toBe(true);
                expect(topHidden()).toBe(false);
                expect(settingsAlone()).toBe(false);
            });
        });

        describe("on the campaign's steps", () => {
            const PAST_SELECT: CampaignStep[] = ["hub", "overview", "briefing", "start", "debrief", "results"];

            it("has the whole top on campaign select", async () => {
                await goTo("/play/campaign", CAMPAIGN_ROUTE);

                expect(topHidden()).toBe(false);
                expect(settingsAlone()).toBe(false);
            });

            it.each(PAST_SELECT)("leaves Settings, alone, within reach on %s", async (name) => {
                await inCampaign();

                await step(() => (campaignFlow.step = name));
                await fake.camera("arrived");

                expect(topHidden()).toBe(false);
                expect(settingsAlone()).toBe(true);
            });
        });

        it("never keeps back a page that places nothing, whatever the camera is doing", async () => {
            await goTo("/play/campaign", CAMPAIGN_ROUTE);
            await step(() => campaignFlowLogic.open(far));
            expect(topHidden()).toBe(true);

            await goTo("/settings", {});

            expect(hidden()).toEqual([false, false, false]);
            expect(settingsAlone()).toBe(false);
        });
    });

    describe("over still pictures", () => {
        it("has the home screen's bars and the version up at once on leaving the campaign, as it always has", async () => {
            await open();
            await goTo("/play/campaign", CAMPAIGN_ROUTE);
            await step(() => campaignFlowLogic.open(far));
            expect(hidden()).toEqual([false, true, true]);
            expect(settingsAlone()).toBe(true);

            await goTo("/play/menu", { scene: "home" });

            expect(scene.phase).toBe("arrived");
            expect(hidden()).toEqual([false, false, false]);
            expect(settingsAlone()).toBe(false);
        });
    });
});
