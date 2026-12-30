// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The campaign's view over the scene: which step's screen is drawn while the camera is on its way. A screen does not
// wait for the camera to arrive; only the faster-than-light of a trip out keeps it back, and leaving for campaign
// select is never kept back. The driver here is made up and reports what it is told to, and the screens are stand-ins
// that say when they are mounted.

import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, KeepAlive, nextTick, ref } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import type { Router } from "vue-router";
import type { Info } from "@main/services/info.service";
import type { SingleplayerCampaign, SingleplayerContent } from "@shared/content/singleplayer";
import { type Edition, editionFeatures } from "@shared/edition";

vi.mock("@renderer/logic/branding", () => ({ brandingLogic: { backgroundPool: () => ["a.jpg", "b.jpg"], has: () => false, planetsBase: () => undefined, missions: () => undefined } }));
const loadWhatFailed = vi.hoisted(() => vi.fn());
vi.mock("@renderer/logic/singleplayer", () => ({
    singleplayerLogic: {
        campaignState: () => ({ available: ["m1", "m2"], completed: [], finished: false, removed: [] }),
        campaignCompleted: () => false,
        tutorialsOf: () => [],
        suspendedOf: () => undefined,
        startCampaign: async () => undefined,
        launch: async () => undefined,
        continueMission: async () => undefined,
        loadContent: () => undefined,
        loadWhatFailed,
        onMissionEnded: () => () => undefined,
    },
}));

// Each screen is stood in for by a mark that notes its mounting: a screen mounted twice plays its entrance twice.
const screens = vi.hoisted(() => {
    const mounts: string[] = [];
    const stand = async (name: string) => {
        const { defineComponent, h, onMounted } = await import("vue");
        return {
            default: defineComponent({
                name: `Stand-in-${name}`,
                setup() {
                    onMounted(() => mounts.push(name));
                    return () => h("div", { class: "screen", "data-screen": name });
                },
            }),
        };
    };
    return { mounts, stand };
});
vi.mock("@renderer/components/campaign/CampaignSelectScreen.vue", () => screens.stand("select"));
vi.mock("@renderer/components/premium/PremiumScreen.vue", () => screens.stand("premium"));
vi.mock("@renderer/components/campaign/TutorialPlanetScreen.vue", () => screens.stand("hub"));
vi.mock("@renderer/components/campaign/MissionOverviewScreen.vue", () => screens.stand("overview"));
vi.mock("@renderer/components/campaign/BriefingScreen.vue", () => screens.stand("briefing"));
vi.mock("@renderer/components/campaign/StartMissionScreen.vue", () => screens.stand("start"));
vi.mock("@renderer/components/campaign/DebriefScreen.vue", () => screens.stand("debrief"));
vi.mock("@renderer/components/campaign/ResultsScreen.vue", () => screens.stand("results"));
vi.mock("@renderer/components/campaign/CampaignNecklace.vue", () => ({ default: { render: () => h("div", { class: "stand-in-necklace" }) } }));

const { campaignFlow, campaignFlowLogic } = await import("@renderer/logic/campaign-flow");
const { CAMPAIGN_PATH } = await import("@renderer/composables/useCampaignRoute");
const { LANDING, resetScene, scene } = await import("@renderer/logic/scene");
const { registerSceneDriver, resetSceneDriver } = await import("@renderer/logic/scene-driver");
const { infosActions } = await import("@renderer/store/infos.store");
const { singleplayerActions } = await import("@renderer/store/singleplayer.store");
const useEdition = (edition: Edition) => infosActions.set({ edition, features: editionFeatures(edition) } as Info);
const { default: CampaignView } = await import("@renderer/views/play/campaign.vue");
type Placement = import("@renderer/logic/scene").Placement;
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

const select = { shot: LANDING, body: "home" };
const overview = (site = "m1") => ({ shot: "overview", body: "line", site });
const briefing = { shot: "briefing", body: "line", site: "m1" };
const drop = { shot: "drop", body: "line", site: "m1" };

/**
 * A driver that sets off for wherever it is asked to go, on a move of the kind the test said the next one is: a trip
 * through faster-than-light, or a move that has none. From there the test says how far the camera has got.
 */
function fakeDriver() {
    const report = ref<SceneReport>({ to: null, phase: "arrived", approach: 1, travelling: false });
    const next = { travelling: false };
    const asked: Placement[] = [];
    const driver: SceneDriver = {
        usable: ref(true),
        ready: ref(true),
        report,
        show(to, how) {
            asked.push({ ...to });
            report.value = how?.cut ? { to: { ...to }, phase: "arrived", approach: 1, travelling: false } : { to: { ...to }, phase: "moving", approach: 0, travelling: next.travelling };
        },
        skip: () => undefined,
        sameBody: () => true,
        canvas: { render: () => null },
        canvasKey: ref<string | undefined>("one"),
    };
    /** The camera gets this far on the move on show. */
    const camera = (phase: SceneReport["phase"], travelling = false) => {
        report.value = { to: report.value.to, phase, approach: phase === "arrived" ? 1 : 0.5, travelling };
        return nextTick();
    };

    return { driver, report, next, asked, camera };
}

let router: Router;
let view: ReturnType<typeof mount> | undefined;

/** The screens drawn now, by step. */
const drawn = () => view!.findAll(".screen").map((screen) => screen.attributes("data-screen"));

/** Take a step of the flow and let the view follow. */
async function step(take: () => void): Promise<void> {
    take();
    await flushPromises();
}

async function showView(): Promise<void> {
    await router.push(CAMPAIGN_PATH);
    view = mount(CampaignView, { global: { plugins: [router], stubs: { DiscardSavedGameModal: true } } });
    await flushPromises();
    screens.mounts.length = 0;
}

describe("the campaign's view over the scene", () => {
    beforeEach(async () => {
        useEdition("steam");
        resetSceneDriver();
        resetScene();
        await nextTick();
        singleplayerActions.clear();
        singleplayerActions.loaded(content);
        Object.assign(campaignFlow, { step: "select", campaign: undefined, tutorial: undefined, missionId: undefined, outcome: undefined, missionTimeMs: undefined });
        router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/:all(.*)", component: { render: () => null } }] });
        screens.mounts.length = 0;
    });

    afterEach(() => {
        view?.unmount();
        view = undefined;
    });

    // The Campaign tab opens the same route in every edition.
    it.each([
        ["steam", "select"],
        ["standalone", "premium"],
    ] as const)("opens on the right screen in the %s edition", async (edition, screen) => {
        useEdition(edition);
        await showView();

        expect(drawn()).toEqual([screen]);
    });

    it("loads again what couldn't be loaded each time it is come back to", async () => {
        const shown = ref(true);
        const Elsewhere = defineComponent({ render: () => h("p") });
        await router.push(CAMPAIGN_PATH);
        view = mount(defineComponent({ setup: () => () => h(KeepAlive, null, { default: () => (shown.value ? h(CampaignView) : h(Elsewhere)) }) }), {
            global: { plugins: [router], stubs: { DiscardSavedGameModal: true } },
        });
        await flushPromises();
        loadWhatFailed.mockClear();

        shown.value = false;
        await nextTick();
        expect(loadWhatFailed).not.toHaveBeenCalled();
        shown.value = true;
        await nextTick();
        expect(loadWhatFailed).toHaveBeenCalledOnce();
    });

    describe("over still pictures", () => {
        it("draws each step's screen at once, as it always has", async () => {
            await showView();
            expect(drawn()).toEqual(["select"]);

            await step(() => campaignFlowLogic.open(campaign));
            expect(drawn()).toEqual(["overview"]);

            await step(() => campaignFlowLogic.briefing());
            expect(drawn()).toEqual(["briefing"]);

            await step(() => campaignFlowLogic.start());
            expect(drawn()).toEqual(["start"]);

            await step(() => campaignFlowLogic.toSelect());
            expect(drawn()).toEqual(["select"]);
            expect(screens.mounts).toEqual(["overview", "briefing", "start", "select"]);
        });
    });

    describe("over a driver's camera", () => {
        let fake: ReturnType<typeof fakeDriver>;

        beforeEach(async () => {
            fake = fakeDriver();
            registerSceneDriver(fake.driver);
            await nextTick();
            await showView();
        });

        /** Open the campaign and let the camera come to rest on its first mission. */
        async function atOverview(): Promise<void> {
            fake.next.travelling = true;
            await step(() => campaignFlowLogic.open(campaign));
            await fake.camera("arrived");
            fake.next.travelling = false;
            screens.mounts.length = 0;
        }

        it("places the scene where each step stands", async () => {
            expect(scene.to).toEqual(select);

            await step(() => campaignFlowLogic.open(campaign));
            await step(() => campaignFlowLogic.briefing());
            await step(() => campaignFlowLogic.start());

            expect(fake.asked.slice(-3)).toEqual([overview(), briefing, drop]);
        });

        it("on a trip to another planet: the screen left goes at once, nothing is drawn over faster-than-light, and the new screen comes in as it clears", async () => {
            expect(drawn()).toEqual(["select"]);
            fake.next.travelling = true;

            await step(() => campaignFlowLogic.open(campaign));
            expect(drawn()).toEqual([]);

            // Out of faster-than-light with the camera still settling in: the screen does not wait for it.
            await fake.camera("arriving");
            expect(scene.phase).toBe("arriving");
            expect(drawn()).toEqual(["overview"]);

            await fake.camera("arrived");
            expect(drawn()).toEqual(["overview"]);
            // Mounted when it came in and not again on arrival: its entrance plays once.
            expect(screens.mounts).toEqual(["overview"]);
        });

        it("keeps the necklace up through faster-than-light on the way to another mission", async () => {
            await atOverview();
            fake.next.travelling = true;

            await step(() => campaignFlowLogic.showMission("m2"));
            expect(drawn()).toEqual([]);
            expect(view!.find(".stand-in-necklace").exists()).toBe(true);
        });

        it("leaving the campaign from another planet: campaign select is drawn at once, over faster-than-light, and stays as the camera comes home", async () => {
            await atOverview();
            fake.next.travelling = true;

            await step(() => campaignFlowLogic.toSelect());

            expect(scene.travelling).toBe(true);
            expect(drawn()).toEqual(["select"]);
            await fake.camera("arriving");
            await fake.camera("arrived");
            expect(drawn()).toEqual(["select"]);
            expect(screens.mounts).toEqual(["select"]);
        });

        it("on a move that has no faster-than-light: the new screen is drawn from the moment the camera sets off", async () => {
            await atOverview();

            await step(() => campaignFlowLogic.briefing());
            expect(scene.phase).toBe("moving");
            expect(drawn()).toEqual(["briefing"]);

            await fake.camera("arrived");
            expect(drawn()).toEqual(["briefing"]);
            expect(screens.mounts).toEqual(["briefing"]);
        });

        it("draws the start screen from the moment the camera sets off on its push-in", async () => {
            await atOverview();
            await step(() => campaignFlowLogic.briefing());
            await fake.camera("arrived");
            screens.mounts.length = 0;

            await step(() => campaignFlowLogic.start());

            expect(scene.phase).toBe("moving");
            expect(drawn()).toEqual(["start"]);
            await fake.camera("arrived");
            expect(screens.mounts).toEqual(["start"]);
        });

        it("keeps the overview up, without mounting it again, along the necklace to another mission", async () => {
            await atOverview();

            await step(() => campaignFlowLogic.showMission("m2"));

            expect(fake.asked.at(-1)).toEqual(overview("m2"));
            expect(scene.phase).toBe("moving");
            expect(drawn()).toEqual(["overview"]);
            await fake.camera("arrived");
            expect(drawn()).toEqual(["overview"]);
            expect(screens.mounts).toEqual([]);
        });

        it("draws nothing over a held trip", async () => {
            await atOverview();
            await step(() => campaignFlowLogic.briefing());

            await fake.camera("held");
            expect(drawn()).toEqual([]);

            await fake.camera("moving");
            expect(drawn()).toEqual(["briefing"]);
        });

        describe("when the player acts before the camera has arrived", () => {
            it("re-aims the camera at the newest step and draws its screen, each screen mounted once", async () => {
                await atOverview();

                // To the briefing, and on to the start before the camera has reached the briefing.
                await step(() => campaignFlowLogic.briefing());
                expect(drawn()).toEqual(["briefing"]);
                await step(() => campaignFlowLogic.start());

                expect(fake.asked.slice(-2)).toEqual([briefing, drop]);
                expect(scene.to).toEqual(drop);
                expect(drawn()).toEqual(["start"]);
                await fake.camera("arrived");
                expect(drawn()).toEqual(["start"]);
                expect(screens.mounts).toEqual(["briefing", "start"]);
            });

            it("acts on the screen that came in as faster-than-light cleared, with the camera still settling in", async () => {
                fake.next.travelling = true;
                await step(() => campaignFlowLogic.open(campaign));
                await fake.camera("arriving");
                expect(drawn()).toEqual(["overview"]);
                fake.next.travelling = false;

                await step(() => campaignFlowLogic.briefing());

                expect(fake.asked.at(-1)).toEqual(briefing);
                expect(drawn()).toEqual(["briefing"]);
            });

            it("goes back from the start to the overview in the middle of the push-in", async () => {
                await atOverview();
                await step(() => campaignFlowLogic.start());
                expect(drawn()).toEqual(["start"]);

                await step(() => campaignFlowLogic.back());

                expect(fake.asked.at(-1)).toEqual(overview());
                expect(drawn()).toEqual(["overview"]);
                expect(screens.mounts).toEqual(["start", "overview"]);
            });

            it("leaves the campaign in the middle of a move: campaign select at once, over the trip's faster-than-light", async () => {
                await atOverview();
                await step(() => campaignFlowLogic.briefing());
                expect(drawn()).toEqual(["briefing"]);
                fake.next.travelling = true;

                await step(() => campaignFlowLogic.toSelect());

                expect(fake.asked.at(-1)).toEqual(select);
                expect(scene.travelling).toBe(true);
                expect(drawn()).toEqual(["select"]);
                // It stays as the effect clears and the camera comes home, mounted the once.
                await fake.camera("arriving");
                expect(drawn()).toEqual(["select"]);
                await fake.camera("arrived");
                expect(drawn()).toEqual(["select"]);
                expect(screens.mounts).toEqual(["briefing", "select"]);
            });

            it("turns back in the middle of faster-than-light: campaign select at once", async () => {
                fake.next.travelling = true;
                await step(() => campaignFlowLogic.open(campaign));
                expect(drawn()).toEqual([]);

                await step(() => campaignFlowLogic.toSelect());

                expect(scene.to).toEqual(select);
                expect(scene.travelling).toBe(true);
                expect(drawn()).toEqual(["select"]);
                await fake.camera("arriving");
                expect(drawn()).toEqual(["select"]);
                expect(screens.mounts).toEqual(["select"]);
            });
        });

        it("draws the screen at once when the driver is lost in the middle of faster-than-light", async () => {
            fake.next.travelling = true;
            await step(() => campaignFlowLogic.open(campaign));
            expect(drawn()).toEqual([]);

            (fake.driver.usable as { value: boolean }).value = false;
            await flushPromises();

            expect(drawn()).toEqual(["overview"]);
        });
    });
});
