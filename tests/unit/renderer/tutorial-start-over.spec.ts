// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// A tutorial mission whose save can't be read, on its briefing: the player is told why and can start that mission
// over, keeping the others' progress. The real flow and singleplayer logic are used; main is stood in for.

import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import type { Info } from "@main/services/info.service";
import type { SingleplayerSave } from "@shared/content/save";
import type { SingleplayerContent, SingleplayerScenario } from "@shared/content/singleplayer";
import { editionFeatures } from "@shared/edition";

const api = vi.hoisted(() => ({ deleteSave: vi.fn(), getSaves: vi.fn(), launch: vi.fn() }));
vi.mock("@renderer/api/singleplayer", () => ({ singleplayerApi: api }));
vi.mock("@renderer/logic/scene", () => ({ LANDING: "landing", setContentPictures: () => undefined }));
vi.stubGlobal(
    "ResizeObserver",
    class {
        observe() {}
        disconnect() {}
    }
);

const { campaignFlow, campaignFlowLogic } = await import("@renderer/logic/campaign-flow");
const { singleplayerLogic } = await import("@renderer/logic/singleplayer");
const { infosActions } = await import("@renderer/store/infos.store");
const { singleplayerActions } = await import("@renderer/store/singleplayer.store");
const { default: BriefingScreen } = await import("@renderer/components/campaign/BriefingScreen.vue");

const ref = (id: string) => ({ kind: "tutorial", source: "official", rootId: "official", id }) as const;
const tutorial = (id: string) =>
    ({
        ...ref(id),
        language: { en: { title: "Moving units" } },
        manifest: { titleKey: "title", descriptionKey: "description", mapName: "map" },
        maps: ["map"],
        archivePath: "archive.sdz",
        compatibility: "dev",
        difficulties: ["Easy"],
        defaultDifficulty: "Easy",
    }) as unknown as SingleplayerScenario;
const won = (id: string) => ({ formatVersion: 1, item: ref(id), plays: { [id]: { victories: 1, failures: 0 } }, recent: [] }) as SingleplayerSave;
const saved = { item: ref("basics"), missionId: "basics", savedAt: "2026-12-17T10:00:00.000Z" };

const Slots = defineComponent({
    setup:
        (_, { slots }) =>
        () =>
            h("div", [slots.default?.(), slots.above?.(), slots.action?.(), slots.below?.()]),
});
const Modal = defineComponent({
    props: { modelValue: Boolean, title: String },
    setup:
        (props, { slots }) =>
        () =>
            props.modelValue ? h("div", { class: "modal" }, [h("h1", props.title), slots.default?.()]) : null,
});

let screen: ReturnType<typeof mount>;
const modal = () => screen.find(".modal");
const button = (words: string) => screen.findAll("button, .button").find((found) => found.text() === words);
const UNREADABLE = "Your saved progress for this tutorial can't be read.";

describe("a tutorial mission whose save can't be read", () => {
    beforeEach(async () => {
        Object.values(api).forEach((mock) => mock.mockReset());
        api.getSaves.mockResolvedValue({ status: "success", data: { saves: [won("combat")], unusable: [ref("basics")] } });
        api.deleteSave.mockResolvedValue({ status: "success", data: undefined });
        api.launch.mockResolvedValue({ status: "success", data: undefined });
        infosActions.set({ edition: "steam", features: editionFeatures("standalone"), lobby: {} } as unknown as Info);
        singleplayerActions.clear();
        singleplayerActions.loaded({ campaigns: [], scenarios: [], tutorials: [tutorial("basics"), tutorial("combat")], problems: [] } as SingleplayerContent);
        singleplayerActions.savesLoaded({ saves: [won("combat")], unusable: [ref("basics")] });
        campaignFlowLogic.openTutorial("official", "official");
        campaignFlowLogic.showMission("basics");
        const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/:all(.*)", component: Slots }] });
        screen = mount(BriefingScreen, { global: { plugins: [router], stubs: { CampaignStage: Slots, CampaignFrame: Slots, Modal } } });
        await flushPromises();
    });

    afterEach(() => screen.unmount());

    async function askToStart() {
        await button("Start mission")!.trigger("click");
        await flushPromises();
    }

    it("says so, and asks before it is started over", async () => {
        expect(screen.find(".warning").text()).toContain(UNREADABLE);

        await askToStart();

        expect(modal().find("h1").text()).toBe("Moving units");
        expect(modal().text()).toContain(UNREADABLE);
        expect(campaignFlow.step).toBe("briefing");
        expect(api.deleteSave).not.toHaveBeenCalled();
        expect(api.launch).not.toHaveBeenCalled();
    });

    it("starts once its save alone has been deleted", async () => {
        await askToStart();
        await button("Delete save and start over")!.trigger("click");
        await flushPromises();

        expect(api.deleteSave).toHaveBeenCalledExactlyOnceWith("tutorial", expect.objectContaining({ id: "basics" }));
        expect(campaignFlow.step).toBe("start");
        expect(api.launch).toHaveBeenCalledOnce();
        expect(singleplayerLogic.itemCompleted(tutorial("combat"))).toBe(true);
    });

    it("is left as it is when the player cancels", async () => {
        await askToStart();
        await button("Cancel")!.trigger("click");

        expect(modal().exists()).toBe(false);
        expect(api.deleteSave).not.toHaveBeenCalled();
        expect(campaignFlow.step).toBe("briefing");
    });

    it("says so when the save couldn't be deleted, and doesn't start", async () => {
        api.deleteSave.mockResolvedValue({ status: "failed", reason: "save_failed" });
        await askToStart();
        await button("Delete save and start over")!.trigger("click");
        await flushPromises();

        expect(modal().find(".error").text()).toBe("Your saved progress couldn't be changed. The log has the details.");
        expect(campaignFlow.step).toBe("briefing");
    });

    it("starts at once when the save can be read by now", async () => {
        api.getSaves.mockResolvedValue({ status: "success", data: { saves: [won("basics")], unusable: [] } });
        await askToStart();

        expect(modal().exists()).toBe(false);
        expect(campaignFlow.step).toBe("start");
    });

    it("isn't offered to be continued until its save can be read", async () => {
        singleplayerActions.suspendedLoaded([saved]);
        await flushPromises();
        expect(button("Continue mission")).toBeUndefined();

        api.getSaves.mockResolvedValue({ status: "success", data: { saves: [won("basics")], unusable: [] } });
        await askToStart();

        expect(campaignFlow.step).toBe("briefing");
        expect(button("Continue mission")).toBeDefined();
    });
});
