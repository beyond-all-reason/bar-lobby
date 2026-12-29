// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Info } from "@main/services/info.service";
import type { Settings } from "@main/services/settings.service";
import type { SingleplayerCampaign, SingleplayerContent } from "@shared/content/singleplayer";
import { Edition, editionFeatures } from "@shared/edition";

// The screen's neighbours are not what is tested: the flow a campaign opens in, and the saves progress is read from.
vi.mock("@renderer/logic/campaign-flow", async () => {
    const { computed, reactive } = await import("vue");
    const { singleplayerStore } = await import("@renderer/store/singleplayer.store");

    return {
        campaignFlow: reactive({ tutorialSkipped: false }),
        campaignFlowLogic: { open: vi.fn(), openTutorial: vi.fn() },
        // As the flow lists them: the official campaigns of the loaded content.
        campaigns: computed(() => (singleplayerStore.content?.campaigns ?? []).filter((listed) => listed.source === "official")),
        isUnderWay: () => progress.underWay,
        openingEntry: () => undefined,
    };
});
const tutorialsCompleted = vi.hoisted(() => vi.fn(() => false));
const progress = vi.hoisted(() => ({ underWay: false, completed: false }));
vi.mock("@renderer/logic/singleplayer", () => ({
    singleplayerLogic: {
        loadErrorOf: () => undefined,
        savesLoadErrorOf: () => undefined,
        saveUnusable: () => false,
        campaignState: () => ({ available: ["mission01"], completed: [], finished: false, removed: [] }),
        campaignCompleted: () => progress.completed,
        campaignSaveProblem: () => undefined,
        campaignUnplayable: () => undefined,
        tutorialsCompleted,
    },
}));
const push = vi.hoisted(() => vi.fn());
vi.mock("vue-router", () => ({ useRouter: () => ({ push }) }));

const { campaignFlow, campaignFlowLogic } = await import("@renderer/logic/campaign-flow");
const { infosActions } = await import("@renderer/store/infos.store");
const { settingsActions } = await import("@renderer/store/settings.store");
const { singleplayerActions } = await import("@renderer/store/singleplayer.store");
const CampaignSelectScreen = (await import("@renderer/components/campaign/CampaignSelectScreen.vue")).default;

const campaign = {
    kind: "campaign",
    source: "official",
    rootId: "official",
    id: "sample-campaign",
    language: {},
    config: { titleKey: "title", descriptionKey: "description" },
    missions: [{ id: "mission01", language: {}, manifest: { titleKey: "title", descriptionKey: "description" } }],
} as unknown as SingleplayerCampaign;
const content = { campaigns: [campaign], scenarios: [], tutorials: [], problems: [] } as unknown as SingleplayerContent;

let screen: ReturnType<typeof mount> | undefined;
async function showCampaignSelect(edition: Edition, devMode: boolean, shownContent = content) {
    infosActions.set({ edition, features: editionFeatures(edition) } as Info);
    settingsActions.changed({ devMode } as Partial<Settings>);
    singleplayerActions.clear();
    singleplayerActions.loaded(shownContent);
    screen = mount(CampaignSelectScreen, { global: { stubs: { SteamOfferModal: true, TutorialModal: true, UiTenebriumButton: true } } });
    await flushPromises();

    return screen;
}

// What the Campaign tab opens is the same route in every edition; the edition alone decides what it shows there.
describe.each([false, true])("campaign select with dev mode %s", (devMode) => {
    beforeEach(() => {
        push.mockReset();
    });

    afterEach(() => {
        screen?.unmount();
        screen = undefined;
    });

    it("shows the campaigns in the steam edition", async () => {
        const shown = await showCampaignSelect("steam", devMode);

        expect(shown.findAll(".campaign")).toHaveLength(1);
        expect(shown.findComponent({ name: "SteamOfferModal" }).exists()).toBe(false);
    });

    it("announces the campaign is coming to Steam in the standalone edition", async () => {
        const shown = await showCampaignSelect("standalone", devMode);

        expect(shown.findComponent({ name: "SteamOfferModal" }).exists()).toBe(true);
        expect(shown.findAll(".campaign")).toHaveLength(0);
    });

    it("leads from the announcement back to the main menu and nowhere else", async () => {
        const shown = await showCampaignSelect("standalone", devMode);

        shown.findComponent({ name: "SteamOfferModal" }).vm.$emit("leave");
        await flushPromises();

        expect(push.mock.calls).toEqual([["/play/menu"]]);
    });
});

describe("the tutorial button of campaign select, once the tutorial has been skipped", () => {
    const withTutorial = { ...content, tutorials: [{ kind: "tutorial", source: "official", rootId: "official", id: "basics" }] } as unknown as SingleplayerContent;

    beforeEach(() => {
        campaignFlow.tutorialSkipped = true;
        vi.mocked(campaignFlowLogic.openTutorial).mockReset();
    });

    afterEach(() => {
        screen?.unmount();
        screen = undefined;
        campaignFlow.tutorialSkipped = false;
        tutorialsCompleted.mockReturnValue(false);
    });

    it("offers a tutorial not completed yet again", async () => {
        const shown = await showCampaignSelect("steam", false, withTutorial);
        expect(shown.findComponent({ name: "TutorialModal" }).exists()).toBe(false);

        await shown.find(".tutorial-again").trigger("click");

        expect(shown.findComponent({ name: "TutorialModal" }).exists()).toBe(true);
        expect(campaignFlowLogic.openTutorial).not.toHaveBeenCalled();
    });

    it("opens a completed tutorial, which is not offered", async () => {
        tutorialsCompleted.mockReturnValue(true);
        const shown = await showCampaignSelect("steam", false, withTutorial);

        await shown.find(".tutorial-again").trigger("click");

        expect(campaignFlowLogic.openTutorial).toHaveBeenCalledExactlyOnceWith("official", "official");
    });
});

describe("a campaign's status on campaign select", () => {
    afterEach(() => {
        screen?.unmount();
        screen = undefined;
        Object.assign(progress, { underWay: false, completed: false });
    });

    // A finished campaign is under way again while a mission of it waits to be continued.
    it.each([
        ["nothing for a new one", false, false, undefined],
        ["its next mission while it is under way", true, false, "In progress · next:"],
        ["that it is complete once it is finished", false, true, "Campaign complete"],
        ["the mission left part-way in a finished one", true, true, "In progress · next:"],
    ])("says %s", async (_, underWay, completed, words) => {
        Object.assign(progress, { underWay, completed });
        const status = (await showCampaignSelect("steam", false)).find(".campaign .status");

        expect(status.exists() ? status.text() : undefined).toBe(words);
    });
});
