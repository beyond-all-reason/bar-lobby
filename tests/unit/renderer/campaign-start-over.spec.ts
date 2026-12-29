// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// A campaign whose save can't be used, on campaign select: the player is told why and can start over, rather than
// being shown a new campaign that won't launch. The real flow and singleplayer logic are used; main is stood in for.

import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import type { Info } from "@main/services/info.service";
import type { SingleplayerSave } from "@shared/content/save";
import type { SingleplayerCampaign, SingleplayerContent } from "@shared/content/singleplayer";
import { editionFeatures } from "@shared/edition";
import { sampleCampaign } from "./sample-campaign";

const api = vi.hoisted(() => ({ deleteSave: vi.fn(), getSaves: vi.fn() }));
vi.mock("@renderer/api/singleplayer", () => ({ singleplayerApi: api }));
vi.mock("@renderer/logic/scene", () => ({ LANDING: "landing", setContentPictures: () => undefined }));
vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const { campaignFlow, campaignUnderWay } = await import("@renderer/logic/campaign-flow");
const { infosActions } = await import("@renderer/store/infos.store");
const { singleplayerActions } = await import("@renderer/store/singleplayer.store");
const { default: CampaignSelectScreen } = await import("@renderer/components/campaign/CampaignSelectScreen.vue");

const Modal = defineComponent({
    name: "ModalStandIn",
    props: { modelValue: Boolean, title: String },
    emits: ["update:modelValue"],
    setup:
        (props, { slots }) =>
        () =>
            props.modelValue ? h("div", { class: "modal" }, [h("h1", props.title), slots.default?.()]) : null,
});

const base = sampleCampaign();
const item = { kind: "campaign", source: base.source, rootId: base.rootId, id: base.id } as const;
const save = (saveVersion: number) => ({ formatVersion: 1, saveVersion, item, plays: { mission01: { victories: 1, failures: 0 } }, recent: [] }) as SingleplayerSave;

let screen: ReturnType<typeof mount> | undefined;
async function showSelect(saveVersion: number, saves: SingleplayerSave[], unusable: (typeof item)[] = []) {
    const campaign: SingleplayerCampaign = { ...base, config: { ...base.config, saveVersion } };
    singleplayerActions.loaded({ campaigns: [campaign], scenarios: [], tutorials: [], problems: [] } as SingleplayerContent);
    singleplayerActions.savesLoaded({ saves, unusable });
    screen = mount(CampaignSelectScreen, { global: { stubs: { Modal } } });
    await flushPromises();
    return screen;
}
const modal = () => screen!.find(".modal");
const button = (words: string) =>
    modal()
        .findAll("button, .button")
        .find((found) => found.text() === words)!;

describe("a campaign whose save can't be used", () => {
    beforeEach(() => {
        infosActions.set({ edition: "steam", features: editionFeatures("steam"), lobby: {} } as unknown as Info);
        singleplayerActions.clear();
        Object.assign(campaignFlow, { step: "select", campaign: undefined, tutorial: undefined, missionId: undefined });
        api.getSaves.mockReset();
        api.getSaves.mockResolvedValue({ status: "success", data: { saves: [], unusable: [item] } });
        api.deleteSave.mockReset();
        api.deleteSave.mockResolvedValue({ status: "success", data: undefined });
    });

    afterEach(() => {
        screen?.unmount();
        screen = undefined;
    });

    it.each([
        ["made with an older version", 2, [save(1)], []],
        ["made with a newer version", 1, [save(2)], []],
        ["can't be read", 1, [], [item]],
    ])("says the save %s, and doesn't open the campaign", async (words, saveVersion, saves, unusable) => {
        const shown = await showSelect(saveVersion, saves, unusable);
        expect(shown.find(".campaign .status").text()).toContain(words);

        await shown.find(".campaign button").trigger("click");
        await flushPromises();

        expect(modal().find("h1").text()).toBe("Sample Campaign");
        expect(modal().text()).toContain(words);
        expect(campaignFlow.step).toBe("select");
        expect(api.deleteSave).not.toHaveBeenCalled();
    });

    it("opens as a new campaign once the player starts over", async () => {
        const shown = await showSelect(2, [save(1)]);
        await shown.find(".campaign button").trigger("click");

        await button("Delete save and start over").trigger("click");
        await flushPromises();

        expect(api.deleteSave).toHaveBeenCalledExactlyOnceWith("campaign", expect.objectContaining({ id: base.id }));
        expect(modal().exists()).toBe(false);
        expect(campaignFlow.step).toBe("overview");
    });

    it("is left as it is when the player cancels", async () => {
        const shown = await showSelect(2, [save(1)]);
        await shown.find(".campaign button").trigger("click");

        await button("Cancel").trigger("click");

        expect(modal().exists()).toBe(false);
        expect(api.deleteSave).not.toHaveBeenCalled();
        expect(campaignFlow.step).toBe("select");
    });

    it("says so when the save couldn't be deleted, and doesn't open", async () => {
        api.deleteSave.mockResolvedValue({ status: "failed", reason: "save_failed" });
        const shown = await showSelect(2, [save(1)]);
        await shown.find(".campaign button").trigger("click");

        await button("Delete save and start over").trigger("click");
        await flushPromises();

        expect(modal().find(".error").text()).toBe("Your saved progress couldn't be changed. The log has the details.");
        expect(campaignFlow.step).toBe("select");
    });

    it("opens with its progress, rather than offering to delete it, when the save can be read by now", async () => {
        const shown = await showSelect(1, [], [item]);
        api.getSaves.mockResolvedValue({ status: "success", data: { saves: [save(1)], unusable: [] } });

        await shown.find(".campaign button").trigger("click");
        await flushPromises();

        expect(modal().exists()).toBe(false);
        expect(campaignFlow.step).toBe("overview");
        expect(campaignUnderWay.value?.id).toBe(base.id);
    });

    it("is told apart from saves that couldn't be loaded, which campaign select says", async () => {
        const shown = await showSelect(1, []);
        expect(shown.find(".note").exists()).toBe(false);

        singleplayerActions.savesLoadFailed("load_failed");
        await flushPromises();
        expect(shown.find(".note").text()).toBe("Your saved progress couldn't be loaded. The log has the details.");
    });

    it("isn't offered to be continued, even with a saved game waiting", async () => {
        singleplayerActions.suspendedLoaded([{ item, missionId: "mission02", savedAt: "2026-12-17T10:00:00.000Z" }]);
        await showSelect(1, [], [item]);
        expect(campaignUnderWay.value).toBeUndefined();

        singleplayerActions.savesLoaded({ saves: [save(1)], unusable: [] });
        expect(campaignUnderWay.value?.id).toBe(base.id);
    });

    it("opens at once with a save that can be used", async () => {
        const shown = await showSelect(1, [save(1)]);
        await shown.find(".campaign button").trigger("click");

        expect(modal().exists()).toBe(false);
        expect(campaignFlow.step).toBe("overview");
    });
});
