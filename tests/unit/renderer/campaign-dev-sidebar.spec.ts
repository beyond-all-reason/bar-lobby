// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The debug sidebar's campaign controls: a picker that opens any mission of the campaign, reached or not, and Pass
// and Fail for the mission on show. The save profile picker beside them is what starts the first-time experience
// over. The real flow and singleplayer logic are behind them; main is stood in for.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reactive, ref } from "vue";
import { enableAutoUnmount, flushPromises, shallowMount } from "@vue/test-utils";
import { applyResult } from "@shared/content/campaign-progress";
import { saveKey, type ReportedResult, type SingleplayerSave } from "@shared/content/save";
import type { CampaignConfig } from "@shared/content/schema/campaign-config";
import type { SingleplayerCampaign, SingleplayerContent, SingleplayerItemRef, SingleplayerKind } from "@shared/content/singleplayer";

const api = vi.hoisted(() => ({
    startSave: vi.fn(async () => ({ status: "failed", reason: "save_failed" })),
    launch: vi.fn(async () => ({ status: "success", data: undefined })),
    recordResult: vi.fn(),
    getSaves: vi.fn(),
    onSaveChanged: vi.fn(),
    onSuspendedChanged: vi.fn(),
    onMissionEnded: vi.fn(),
}));
// Where the client is, and where the sidebar sends it.
const router = vi.hoisted(() => ({ currentRoute: { value: { path: "/" } }, getRoutes: () => [], replace: vi.fn(), push: vi.fn() }));
vi.mock("@renderer/api/singleplayer", () => ({ singleplayerApi: api }));
vi.mock("@renderer/logic/scene", () => ({ LANDING: "landing", setContentPictures: () => undefined, forgetScenePictures: () => undefined }));
vi.mock("vue-router", () => ({ useRouter: () => router, useRoute: () => router.currentRoute.value }));
vi.mock("@renderer/store/infos.store", () => ({ infosStore: { branding: undefined, features: { officialContent: false } } }));

import DebugSidebar from "@renderer/components/misc/DebugSidebar.vue";
import { campaignFlow, campaignFlowLogic, entries } from "@renderer/logic/campaign-flow";
import { settingsActions } from "@renderer/store/settings.store";
import { singleplayerActions } from "@renderer/store/singleplayer.store";

// A campaign of three missions in a line: winning each opens the next, and the third ends it.
const config = {
    saveVersion: 1,
    missions: { first: { victoryUnlocks: ["second"] }, second: { victoryUnlocks: ["third"] }, third: {} },
    startMission: ["first"],
    finalMission: ["third"],
} as unknown as CampaignConfig;
const mission = (id: string) => ({ id, language: { en: { [`${id}.title`]: `Sample ${id}` } }, manifest: { titleKey: `${id}.title`, descriptionKey: "d" } });
const campaign = {
    kind: "campaign",
    source: "official",
    rootId: "official",
    id: "line",
    language: {},
    config,
    missions: ["first", "second", "third"].map(mission),
} as unknown as SingleplayerCampaign;
const own = { ...campaign, source: "custom", rootId: "custom", id: "own" } as unknown as SingleplayerCampaign;
const content = (campaigns: SingleplayerCampaign[]) => ({ campaigns, scenarios: [], tutorials: [], problems: [] }) as unknown as SingleplayerContent;

// Stands in for main, which applies each result under the campaign's rules and returns the save as written.
function fakeMain() {
    const disk = new Map<string, SingleplayerSave>();
    api.recordResult.mockReset();
    api.recordResult.mockImplementation(async (kind: SingleplayerKind, ref: SingleplayerItemRef, result: ReportedResult) => {
        const key = saveKey(kind, ref);
        const save = disk.get(key) ?? { formatVersion: 1, item: { kind, source: ref.source, rootId: ref.rootId, id: ref.id }, plays: {}, recent: [] };
        const updated = { ...save, ...applyResult(config, save, result) };
        disk.set(key, updated);
        return { status: "success", data: structuredClone(updated) };
    });
    api.getSaves.mockReset();
    api.getSaves.mockResolvedValue({ status: "success", data: { saves: [], unusable: [] } });
}

function mountSidebar() {
    const wrapper = shallowMount(DebugSidebar, {
        global: { provide: { sceneDevToolsOpen: reactive<Record<string, boolean>>({}), serverSettingsOpen: ref(false) }, renderStubDefaultSlot: true },
    });
    const picker = (label: string) => wrapper.findAll("select-stub").find((stub) => stub.attributes("label") === label);
    // A choice made in a picker, as the control reports it.
    const choose = async (label: string, value: string) => {
        wrapper
            .findAllComponents({ name: "Select" })
            .find((select) => select.props("label") === label)!
            .vm.$emit("update:modelValue", value);
        await flushPromises();
    };
    const options = (label: string) =>
        (
            wrapper
                .findAllComponents({ name: "Select" })
                .find((select) => select.props("label") === label)!
                .props("options") as { id: string; label: string }[]
        ).map((option) => [option.id, option.label]);
    const shown = (label: string) =>
        wrapper
            .findAllComponents({ name: "Select" })
            .find((select) => select.props("label") === label)!
            .props("modelValue");
    const button = (label: string) => wrapper.findAll("button-stub").find((stub) => stub.text() === label);
    const press = async (label: string) => {
        await button(label)!.trigger("click");
        await flushPromises();
    };

    return { picker, choose, options, shown, button, press };
}

const place = () => ({ step: campaignFlow.step, missionId: campaignFlow.missionId, outcome: campaignFlow.outcome });
const progress = () => entries.value.map((entry) => `${entry.id}:${entry.completed ? "won" : entry.available ? "open" : "locked"}`);

enableAutoUnmount(afterEach);

beforeEach(async () => {
    fakeMain();
    singleplayerActions.clear();
    singleplayerActions.loaded(content([own, campaign]));
    singleplayerActions.savesLoaded({ saves: [], unusable: [] });
    Object.assign(campaignFlow, { step: "select", campaign: undefined, tutorial: undefined, missionId: undefined, outcome: undefined, missionTimeMs: undefined, tutorialSkipped: undefined });
    settingsActions.changed({ devMode: true });
    router.currentRoute.value.path = "/";
    router.push.mockClear();
});

describe("the debug sidebar's mission picker", () => {
    it("lists every mission of the campaign in its order, each with its number, id and title, those not reached among them", () => {
        const { options, shown } = mountSidebar();

        expect(options("Mission")).toEqual([
            ["first", "1 · first · Sample first"],
            ["second", "2 · second · Sample second"],
            ["third", "3 · third · Sample third"],
        ]);
        // Nothing is on show at campaign select.
        expect(shown("Mission")).toBeUndefined();
    });

    it("opens the overview of the mission chosen, whatever the save says, and goes to the campaign's view", async () => {
        const { choose, shown } = mountSidebar();

        await choose("Mission", "third");

        expect(place()).toEqual({ step: "overview", missionId: "third", outcome: undefined });
        expect(progress()).toEqual(["first:open", "second:locked", "third:locked"]);
        expect(router.push).toHaveBeenCalledExactlyOnceWith("/play/campaign");
        expect(shown("Mission")).toBe("third");
    });

    it("stays on the campaign's view when the client is already there", async () => {
        router.currentRoute.value.path = "/play/campaign";
        const { choose } = mountSidebar();

        await choose("Mission", "second");

        expect(place()).toEqual({ step: "overview", missionId: "second", outcome: undefined });
        expect(router.push).not.toHaveBeenCalled();
    });

    it("is not there, nor Pass and Fail, where the install has no official campaign", () => {
        singleplayerActions.loaded(content([own]));
        const { picker, button } = mountSidebar();

        expect(picker("Mission")).toBeUndefined();
        expect(button("Pass mission")).toBeUndefined();
        expect(button("Fail mission")).toBeUndefined();
    });
});

describe("the debug sidebar's Pass and Fail", () => {
    it("pass the mission on show from its overview: recorded once, the debrief shown, the next mission opened", async () => {
        const { choose, press } = mountSidebar();
        await choose("Mission", "first");

        await press("Pass mission");

        expect(api.recordResult).toHaveBeenCalledExactlyOnceWith("campaign", expect.objectContaining({ id: "line" }), { missionId: "first", outcome: "victory" });
        expect(place()).toEqual({ step: "debrief", missionId: "first", outcome: "victory" });
        expect(progress()).toEqual(["first:won", "second:open", "third:locked"]);
        expect(campaignFlow.missionTimeMs).toBeUndefined();
    });

    it("fail the mission on show from its briefing: recorded once, the results shown, nothing opened", async () => {
        const { choose, press } = mountSidebar();
        await choose("Mission", "first");
        campaignFlowLogic.briefing();

        await press("Fail mission");

        expect(api.recordResult).toHaveBeenCalledExactlyOnceWith("campaign", expect.objectContaining({ id: "line" }), { missionId: "first", outcome: "failure" });
        expect(place()).toEqual({ step: "results", missionId: "first", outcome: "failure" });
        expect(progress()).toEqual(["first:open", "second:locked", "third:locked"]);
    });

    it("are switched off on campaign select and while a result is on show, and record nothing then", async () => {
        const { choose, button, press } = mountSidebar();
        expect(button("Pass mission")!.attributes("disabled")).toBe("true");
        expect(button("Fail mission")!.attributes("disabled")).toBe("true");
        await press("Pass mission");
        expect(api.recordResult).not.toHaveBeenCalled();

        await choose("Mission", "first");
        expect(button("Pass mission")!.attributes("disabled")).toBe("false");
        await press("Fail mission");
        expect(place().step).toBe("results");

        expect(button("Pass mission")!.attributes("disabled")).toBe("true");
        await press("Pass mission");
        expect(api.recordResult).toHaveBeenCalledTimes(1);
        expect(place()).toEqual({ step: "results", missionId: "first", outcome: "failure" });
    });
});
