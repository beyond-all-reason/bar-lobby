// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Campaign select when the install carries more than the campaigns that are ready: one the branding pack still
// announces as not ready yet, or a test campaign the pack knows nothing of. The flow's own list of campaigns is
// used, not a stand-in, as what it leaves out is what is tested.

import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Info } from "@main/services/info.service";
import type { SingleplayerCampaign, SingleplayerContent } from "@shared/content/singleplayer";
import { editionFeatures } from "@shared/edition";
import type { MissionPresentations } from "@shared/mission-presentation";

vi.mock("@renderer/logic/theme", () => ({ themeLogic: { setEnabled: vi.fn() } }));
vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const { campaignFlow, campaigns, devCampaign } = await import("@renderer/logic/campaign-flow");
const { brandingLogic } = await import("@renderer/logic/branding");
const { infosActions } = await import("@renderer/store/infos.store");
const { singleplayerActions } = await import("@renderer/store/singleplayer.store");
const CampaignSelectScreen = (await import("@renderer/components/campaign/CampaignSelectScreen.vue")).default;

const campaignOf = (id: string) =>
    ({
        kind: "campaign",
        source: "official",
        rootId: "official",
        id,
        language: {},
        compatibility: [],
        config: { titleKey: `Title of ${id}`, descriptionKey: "", missions: { m1: {} }, startMission: ["m1"], finalMission: ["m1"] },
        missions: [{ id: "m1", language: {}, manifest: { titleKey: "title", descriptionKey: "description" } }],
    }) as unknown as SingleplayerCampaign;

// By id, as main lists them: the one that is not ready comes first.
const [early, ready, stray] = [campaignOf("a-sequel"), campaignOf("first-campaign"), campaignOf("0-test")];
const announcing: MissionPresentations = {
    "a-sequel": { language: {}, missions: {}, upcoming: { title: "The Sequel", button: "LOCKED" } },
    "first-campaign": { language: {}, missions: {}, kicker: "First" },
};

let screen: ReturnType<typeof mount> | undefined;
async function select(missions: MissionPresentations | undefined, ...listed: SingleplayerCampaign[]) {
    infosActions.set({ edition: "steam", features: editionFeatures("steam"), branding: { backgrounds: [], intro: [], fonts: [], textures: [], missions } } as unknown as Info);
    singleplayerActions.clear();
    singleplayerActions.loaded({ campaigns: listed, scenarios: [], tutorials: [], problems: [] } as unknown as SingleplayerContent);
    screen = mount(CampaignSelectScreen, { global: { stubs: { SteamOfferModal: true, TutorialModal: true, StartOverModal: true } } });
    await flushPromises();

    return { playable: screen.findAll(".campaign .name").map((name) => name.text()), locked: screen.findAll(".upcoming .name").map((name) => name.text()) };
}

describe("campaign select while the pack announces a campaign as not ready", () => {
    beforeEach(() => {
        brandingLogic.setBrandedMode(true);
        Object.assign(campaignFlow, { step: "select", campaign: undefined, tutorial: undefined });
    });
    afterEach(() => {
        screen?.unmount();
        screen = undefined;
    });

    it("keeps it locked beside the ready one, though the install has content for it", async () => {
        expect(await select(announcing, early, ready)).toEqual({ playable: ["Title of first-campaign"], locked: ["The Sequel"] });
        // Nor can anything else in the flow come upon it.
        expect(campaigns.value.map((campaign) => campaign.id)).toEqual(["first-campaign"]);
        expect(devCampaign.value?.id).toBe("first-campaign");
    });

    it("keeps it locked when it is all there is, and when its announcement cannot be used", async () => {
        expect(await select(announcing, early)).toEqual({ playable: [], locked: ["The Sequel"] });
        screen!.unmount();
        expect(await select({ ...announcing, "a-sequel": { language: {}, missions: {}, closed: true } }, early, ready)).toEqual({ playable: ["Title of first-campaign"], locked: [] });
    });

    it("lists no campaign the pack knows nothing of, so a test campaign does not take the locked one's place", async () => {
        expect(await select(announcing, stray, early, ready)).toEqual({ playable: ["Title of first-campaign"], locked: ["The Sequel"] });
    });

    it("lists what there is when the pack knows none of it", async () => {
        expect(await select(announcing, stray)).toEqual({ playable: ["Title of 0-test"], locked: ["The Sequel"] });
    });

    it("lists every campaign once the pack announces none, and in unbranded mode", async () => {
        const all = ["Title of a-sequel", "Title of first-campaign"];
        expect(await select({ ...announcing, "a-sequel": { language: {}, missions: {} } }, early, ready)).toEqual({ playable: all, locked: [] });
        screen!.unmount();
        brandingLogic.setBrandedMode(false);
        expect(await select(announcing, early, ready)).toEqual({ playable: all, locked: [] });
    });
});
