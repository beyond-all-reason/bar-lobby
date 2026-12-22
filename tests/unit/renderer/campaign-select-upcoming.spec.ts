// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Campaign select with a campaign the branding pack announces as not ready yet: that the pack's words for it are
// shown as plain text, and that opening the campaign beside it waits for its layer to leave.

import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Info } from "@main/services/info.service";
import type { Settings } from "@main/services/settings.service";
import type { SingleplayerCampaign, SingleplayerContent } from "@shared/content/singleplayer";
import { Edition, editionFeatures } from "@shared/edition";
import type { MissionPresentations, ResolvedUpcomingCampaign } from "@shared/mission-presentation";

// The screen's neighbours are not what is tested: the flow a campaign opens in, and the saves progress is read from.
vi.mock("@renderer/logic/campaign-flow", async () => {
    const { computed, reactive } = await import("vue");
    const { singleplayerStore } = await import("@renderer/store/singleplayer.store");

    return {
        campaignFlow: reactive({ tutorialSkipped: false, step: "select" }),
        campaignFlowLogic: { open: vi.fn(), openTutorial: vi.fn() },
        campaigns: computed(() => (singleplayerStore.content?.campaigns ?? []).filter((listed) => listed.source === "official")),
        isUnderWay: () => false,
        openingEntry: () => undefined,
    };
});
const saveProblem = vi.hoisted(() => vi.fn<() => string | undefined>(() => undefined));
vi.mock("@renderer/logic/singleplayer", () => ({
    singleplayerLogic: {
        loadErrorOf: () => undefined,
        savesLoadErrorOf: () => undefined,
        saveUnusable: () => false,
        campaignCompleted: () => false,
        campaignSaveProblem: saveProblem,
        campaignUnplayable: () => undefined,
        tutorialsCompleted: () => false,
    },
}));
vi.mock("@renderer/logic/theme", () => ({ themeLogic: { setEnabled: vi.fn() } }));
const push = vi.hoisted(() => vi.fn());
vi.mock("vue-router", () => ({ useRouter: () => ({ push }) }));

const { campaignFlow, campaignFlowLogic } = await import("@renderer/logic/campaign-flow");
const { brandingLogic } = await import("@renderer/logic/branding");
const { missionPresentationLogic } = await import("@renderer/logic/mission-presentation");
const { infosActions } = await import("@renderer/store/infos.store");
const { settingsActions } = await import("@renderer/store/settings.store");
const { singleplayerActions } = await import("@renderer/store/singleplayer.store");
const CampaignSelectScreen = (await import("@renderer/components/campaign/CampaignSelectScreen.vue")).default;

const campaignOf = (id: string) =>
    ({
        kind: "campaign",
        source: "official",
        rootId: "official",
        id,
        language: {},
        config: { titleKey: "title", descriptionKey: "description" },
        missions: [{ id: "mission01", language: {}, manifest: { titleKey: "title", descriptionKey: "description" } }],
    }) as unknown as SingleplayerCampaign;
const campaign = campaignOf("sample-campaign");
const contentOf = (...campaigns: SingleplayerCampaign[]) => ({ campaigns, scenarios: [], tutorials: [], problems: [] }) as unknown as SingleplayerContent;

// As main hands it over: the texts as the pack wrote them, the pictures as URLs.
const announced: ResolvedUpcomingCampaign = {
    kicker: "sequel.kicker",
    title: "Sample Sequel",
    pitch: "A second sample campaign, told in a line or two.",
    status: "Locked until the sample campaign is finished",
    button: "LOCKED",
};
const packWith = (upcoming: ResolvedUpcomingCampaign | undefined, more: MissionPresentations = {}): MissionPresentations => ({
    "sample-campaign": { language: {}, missions: { mission01: { language: {}, place: { planet: "sample-planet" } } } },
    "second-campaign": { language: { en: { "sequel.kicker": "Second campaign" }, fr: { "sequel.kicker": "Deuxième campagne" } }, missions: {}, ...(upcoming && { upcoming }) },
    ...more,
});
const brandingWith = (missions: MissionPresentations | undefined) => ({ backgrounds: [], intro: [], fonts: [], textures: [], missions });

let screen: ReturnType<typeof mount> | undefined;
async function showCampaignSelect(missions: MissionPresentations | undefined, { edition = "steam" as Edition, content = contentOf(campaign), realTransitions = false } = {}) {
    infosActions.set({ edition, features: editionFeatures(edition), branding: brandingWith(missions) } as unknown as Info);
    settingsActions.changed({ devMode: false } as Partial<Settings>);
    singleplayerActions.clear();
    singleplayerActions.loaded(content);
    screen = mount(CampaignSelectScreen, {
        attachTo: document.body,
        global: { stubs: { SteamOfferModal: true, TutorialModal: true, StartOverModal: true, ...(realTransitions ? { transition: false } : {}) } },
    });
    await flushPromises();

    return screen;
}

beforeEach(() => {
    brandingLogic.setBrandedMode(true);
    vi.mocked(campaignFlowLogic.open).mockReset();
    push.mockReset();
    saveProblem.mockReturnValue(undefined);
    campaignFlow.tutorialSkipped = false;
    campaignFlow.step = "select";
});

afterEach(() => {
    screen?.unmount();
    screen = undefined;
});

describe("the campaign a pack announces as not ready yet", () => {
    it("is found by the id the install has no campaign for, in the language asked for", () => {
        infosActions.set({ branding: brandingWith(packWith(announced)) } as unknown as Info);

        expect(missionPresentationLogic.upcoming(["sample-campaign"], "en")).toEqual({ id: "second-campaign", ...announced, kicker: "Second campaign", markUrl: undefined, pictureUrl: undefined });
        expect(missionPresentationLogic.upcoming(["sample-campaign"], "fr-CA")?.kicker).toBe("Deuxième campagne");
        // The install has that campaign by now: there is nothing left to announce.
        expect(missionPresentationLogic.upcoming(["sample-campaign", "second-campaign"], "en")).toBeUndefined();
    });

    it("is none without a pack, in unbranded mode, or when the pack announces none", () => {
        infosActions.set({ branding: undefined } as unknown as Info);
        expect(missionPresentationLogic.upcoming([], "en")).toBeUndefined();

        infosActions.set({ branding: brandingWith(packWith(undefined)) } as unknown as Info);
        expect(missionPresentationLogic.upcoming([], "en")).toBeUndefined();

        infosActions.set({ branding: brandingWith(packWith(announced)) } as unknown as Info);
        brandingLogic.setBrandedMode(false);
        expect(missionPresentationLogic.upcoming([], "en")).toBeUndefined();
    });
});

describe("campaign select with a campaign that is not ready yet", () => {
    it("shows the pack's words as plain text, never as markup", async () => {
        const markup = '<img src=x onerror="window.pwned = true"><b>Bold</b>';
        const shown = await showCampaignSelect(packWith({ kicker: markup, title: markup, pitch: markup, status: markup, button: markup }));
        const block = shown.find(".upcoming");

        for (const part of [".kicker", ".name", ".pitch", ".status", "button"]) expect(block.find(part).text(), part).toBe(markup);
        expect(block.find("img").exists()).toBe(false);
        expect(block.find("b").exists()).toBe(false);
    });

    it("opens the campaign beside it only once the layer has left", async () => {
        const shown = await showCampaignSelect(packWith(announced), { realTransitions: true });
        // Whether the layer was still there at the moment the campaign opened.
        const layerAtOpening: boolean[] = [];
        vi.mocked(campaignFlowLogic.open).mockImplementation(() => void layerAtOpening.push(document.querySelector(".upcoming-layer") !== null));

        await shown.find(".campaign button").trigger("click");
        // The layer is on its way off and the block is fading; nothing has opened yet.
        expect(campaignFlowLogic.open).not.toHaveBeenCalled();
        expect(shown.find(".upcoming").classes()).toContain("leaving");

        // A second press while it leaves changes nothing.
        await shown.find(".campaign button").trigger("click");
        await vi.waitFor(() => expect(campaignFlowLogic.open).toHaveBeenCalledExactlyOnceWith(campaign));
        expect(layerAtOpening).toEqual([false]);
    });

    it("does not open the campaign for a player who has gone elsewhere while the layer left", async () => {
        const shown = await showCampaignSelect(packWith(announced), { realTransitions: true });

        await shown.find(".campaign button").trigger("click");
        expect(shown.find(".upcoming").classes()).toContain("leaving");
        // The tutorial, or anything else that takes the flow off campaign select, in the meantime.
        campaignFlow.step = "overview";

        await vi.waitFor(() => expect(shown.find(".upcoming").classes()).not.toContain("leaving"));
        expect(campaignFlowLogic.open).not.toHaveBeenCalled();
    });
});

describe("campaign select without a campaign that is not ready yet", () => {
    it("has no layer and no second block when the pack announces none, and opens a campaign at once", async () => {
        const shown = await showCampaignSelect(packWith(undefined));

        expect(shown.find(".upcoming-layer").exists()).toBe(false);
        expect(shown.findAll(".campaign")).toHaveLength(1);
        await shown.find(".campaign button").trigger("click");
        expect(campaignFlowLogic.open).toHaveBeenCalledExactlyOnceWith(campaign);
    });

    it("has none in an edition without official content, whatever the pack says", async () => {
        const shown = await showCampaignSelect(packWith(announced), { edition: "standalone" });

        expect(shown.findComponent({ name: "SteamOfferModal" }).exists()).toBe(true);
        expect(shown.find(".upcoming-layer").exists()).toBe(false);
        expect(shown.findAll(".campaign")).toHaveLength(0);
    });
});

describe("the pack's kicker and mark over a campaign to play", () => {
    const withHead = (head: { kicker?: string; mark?: string }, upcoming: ResolvedUpcomingCampaign | undefined = announced): MissionPresentations => {
        const pack = packWith(upcoming);
        pack["sample-campaign"] = { ...pack["sample-campaign"], language: { en: { "sample.kicker": "First campaign" }, fr: { "sample.kicker": "Première campagne" } }, ...head };

        return pack;
    };

    it("are found by the campaign's id, the kicker in the language asked for", () => {
        infosActions.set({ branding: brandingWith(withHead({ kicker: "sample.kicker", mark: "bar://pack/missions/_shared/mark.svg" })) } as unknown as Info);

        expect(missionPresentationLogic.head("sample-campaign", "en")).toEqual({ kicker: "First campaign", markUrl: "bar://pack/missions/_shared/mark.svg" });
        expect(missionPresentationLogic.head("sample-campaign", "fr")).toMatchObject({ kicker: "Première campagne" });
        expect(missionPresentationLogic.head("third-campaign", "en")).toEqual({});
        // An id that is the name of something every object has is not the pack's.
        expect(missionPresentationLogic.head("constructor", "en")).toEqual({});
        brandingLogic.setBrandedMode(false);
        expect(missionPresentationLogic.head("sample-campaign", "en")).toEqual({});
    });

    it("show a kicker with markup in it as plain text", async () => {
        const markup = '<img src=x onerror="window.pwned = true"><b>Bold</b>';
        const shown = await showCampaignSelect(withHead({ kicker: markup }));

        expect(shown.find(".campaign .head .kicker").text()).toBe(markup);
        expect(shown.find(".campaign img").exists()).toBe(false);
        expect(shown.find(".campaign b").exists()).toBe(false);
    });
});
