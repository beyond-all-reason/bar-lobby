// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The client's own interface over the scene: the bars and the home screens' view. On the way home from another planet
// they are kept back while the trip's faster-than-light is in the way, and come in as it clears with the camera still
// settling in; on any move that has none they are there at once. The driver here is made up and reports what it is
// told to.

import { shallowMount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";

Object.defineProperty(window, "barNavigation", { value: { onNavigateTo: vi.fn() }, writable: true });

vi.mock("@renderer/store/settings.store", () => ({ settingsStore: { isInitialized: true, skipIntro: true, devMode: false } }));
vi.mock("@renderer/store/infos.store", () => ({ infosStore: { lobby: { version: "1.2.3" } } }));
vi.mock("@renderer/store/battle.store", () => ({ battleStore: { isLobbyOpened: false, isSelectingGameMode: false } }));
vi.mock("@renderer/store/me.store", () => ({ me: {} }));
vi.mock("@renderer/store/connection.store", () => ({ connectionStore: { isAuthenticated: true, isConnected: true, isReconnecting: false } }));
vi.mock("@renderer/store/tachyon.store", () => ({ tachyonStore: {} }));
vi.mock("@renderer/utils/play-random-music", () => ({ playRandomMusic: vi.fn() }));
vi.mock("@renderer/composables/useGlobalKeybindings", () => ({ useGlobalKeybindings: vi.fn() }));
vi.mock("@renderer/logic/branding", () => ({ brandingLogic: { backgroundPool: () => ["a.jpg", "b.jpg"], has: () => false, planetsBase: () => undefined } }));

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
const { campaignFlow } = await import("@renderer/logic/campaign-flow");
const { LANDING, resetScene, scene, show } = await import("@renderer/logic/scene");
const { registerSceneDriver, resetSceneDriver } = await import("@renderer/logic/scene-driver");
type SceneDriver = import("@renderer/logic/scene-driver").SceneDriver;
type SceneReport = import("@renderer/logic/scene-driver").SceneReport;

const home = { shot: LANDING, body: "home" };
const mission = { shot: "overview", body: "line", site: "m1" };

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

const topBarHidden = () => app!.findComponent({ name: "NavBar" }).classes().includes("hidden");
const bottomBarHidden = () => (app!.findComponent({ name: "BottomBar" }).attributes("style") ?? "").includes("display: none");
const viewHidden = () => app!.find(".view-container").classes().includes("veiled");

describe("the client's interface over the scene", () => {
    beforeEach(async () => {
        resetSceneDriver();
        resetScene();
        await nextTick();
        campaignFlow.step = "select";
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
            await goTo("/play/campaign", { scene: "campaign", hideBottomBar: true });
            campaignFlow.step = "overview";
            show(mission);
            await fake.camera("arrived");
        }

        it("has the home screen's bars and view up at rest", () => {
            expect(scene.to).toEqual(home);
            expect([topBarHidden(), bottomBarHidden(), viewHidden()]).toEqual([false, false, false]);
        });

        it("leaving the campaign for the home screen from another planet: nothing over faster-than-light, then all of it as that clears", async () => {
            await inCampaign();

            await goTo("/play/menu", { scene: "home" });

            expect(scene.to).toEqual(home);
            expect(scene.travelling).toBe(true);
            expect([topBarHidden(), bottomBarHidden(), viewHidden()]).toEqual([true, true, true]);

            // Out of faster-than-light, the camera still coming home behind it.
            await fake.camera("arriving");
            expect(scene.phase).toBe("arriving");
            expect([topBarHidden(), bottomBarHidden(), viewHidden()]).toEqual([false, false, false]);

            await fake.camera("arrived");
            expect([topBarHidden(), bottomBarHidden(), viewHidden()]).toEqual([false, false, false]);
        });

        it("leaving the campaign for the home screen from the home planet: all of it at once, the camera still moving", async () => {
            await goTo("/play/campaign", { scene: "campaign", hideBottomBar: true });
            show({ shot: "overview", body: "home", site: "m1" });
            await fake.camera("moving");

            await goTo("/play/menu", { scene: "home" });

            expect(scene.phase).toBe("moving");
            expect(scene.travelling).toBe(false);
            expect([topBarHidden(), bottomBarHidden(), viewHidden()]).toEqual([false, false, false]);
        });

        it("leaving a mission for campaign select: the top bar comes in as faster-than-light clears, with campaign select", async () => {
            await inCampaign();
            expect(topBarHidden()).toBe(true);

            campaignFlow.step = "select";
            show(home);
            await nextTick();
            expect(topBarHidden()).toBe(true);

            await fake.camera("arriving");
            expect(topBarHidden()).toBe(false);
            // The campaign's route has no bottom bar, and its view keeps its own screens back.
            expect(bottomBarHidden()).toBe(true);
            expect(viewHidden()).toBe(false);
        });

        it("never keeps back a page that places nothing, whatever the camera is doing", async () => {
            await inCampaign();
            await goTo("/play/menu", { scene: "home" });
            expect(viewHidden()).toBe(true);

            await goTo("/settings", {});

            expect([topBarHidden(), bottomBarHidden(), viewHidden()]).toEqual([false, false, false]);
        });
    });

    describe("over still pictures", () => {
        it("has the home screen's bars and view up at once on leaving the campaign, as it always has", async () => {
            await open();
            await goTo("/play/campaign", { scene: "campaign", hideBottomBar: true });
            campaignFlow.step = "overview";
            show(mission);
            await nextTick();
            expect(topBarHidden()).toBe(true);

            await goTo("/play/menu", { scene: "home" });

            expect(scene.phase).toBe("arrived");
            expect([topBarHidden(), bottomBarHidden(), viewHidden()]).toEqual([false, false, false]);
        });
    });
});
