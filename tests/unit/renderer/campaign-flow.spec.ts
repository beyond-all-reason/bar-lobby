// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyResult, countPlay } from "@shared/content/campaign-progress";
import type { MissionEnded } from "@shared/content/mission-result";
import { saveKey, type ReportedResult, type SingleplayerSave } from "@shared/content/save";
import type { CampaignConfig } from "@shared/content/schema/campaign-config";
import type { SingleplayerCampaign, SingleplayerContent, SingleplayerItemRef, SingleplayerKind, SingleplayerScenario } from "@shared/content/singleplayer";
import type { SuspendedMission } from "@shared/content/suspended-mission";

// How the flow moves on once a mission's game has closed, with the real singleplayer logic recording the result.
// Main is stood in for; the scene the flow places is not what is tested.
const api = vi.hoisted(() => ({
    startSave: vi.fn(),
    launch: vi.fn(async () => ({ status: "success", data: undefined })),
    recordResult: vi.fn(),
    onSaveChanged: vi.fn(),
    onSuspendedChanged: vi.fn(),
    onMissionEnded: vi.fn(),
}));
vi.mock("@renderer/api/singleplayer", () => ({ singleplayerApi: api }));
vi.mock("@renderer/logic/scene", () => ({ LANDING: "landing", setContentPictures: () => undefined }));

const { campaignFlow, campaignFlowLogic, campaigns, campaignUnderWay, currentCampaign } = await import("@renderer/logic/campaign-flow");
const { initSingleplayerLogic } = await import("@renderer/logic/singleplayer");
const { settingsActions } = await import("@renderer/store/settings.store");
const { singleplayerActions } = await import("@renderer/store/singleplayer.store");

// What main reports once a game has closed. Gives a promise that settles once the flow has moved on.
let reportEnded!: (ended: MissionEnded) => Promise<void>;
api.onMissionEnded.mockImplementation((handler) => (reportEnded = handler));
initSingleplayerLogic();

// A campaign of two missions in a line: winning the first opens the second, which ends it.
const config = { missions: { first: { victoryUnlocks: ["second"] }, second: {} }, startMission: ["first"], finalMission: ["second"] } as unknown as CampaignConfig;
const mission = (id: string) => ({ id, language: {}, manifest: { titleKey: "t", descriptionKey: "d" } });
const campaign = {
    kind: "campaign",
    source: "official",
    rootId: "official",
    id: "line",
    language: {},
    config,
    missions: ["first", "second"].map(mission),
} as unknown as SingleplayerCampaign;
const tutorial = (id: string) => ({ kind: "tutorial", source: "official", rootId: "official", id, language: {}, manifest: mission(id).manifest }) as unknown as SingleplayerScenario;
const content = { campaigns: [campaign], scenarios: [], tutorials: [tutorial("basics"), tutorial("combat")], problems: [] } as unknown as SingleplayerContent;

const line = { kind: "campaign", source: "official", rootId: "official", id: "line" } as const;
const basics = { kind: "tutorial", source: "official", rootId: "official", id: "basics" } as const;
const won = (missionId: string, item: MissionEnded["item"] = line): MissionEnded => ({ item, missionId, result: { outcome: "victory", durationMs: 615_500 } });
const lost = (missionId: string): MissionEnded => ({ item: line, missionId, result: { outcome: "failure", durationMs: 120_000 } });
const unfinished = (missionId: string, item: MissionEnded["item"] = line): MissionEnded => ({ item, missionId });

// Stands in for main, which applies each result under the item's rules and returns the save as written.
const disk = new Map<string, SingleplayerSave>();
function fakeMain() {
    disk.clear();
    api.startSave.mockReset();
    api.startSave.mockImplementation(async (kind: SingleplayerKind, ref: SingleplayerItemRef) => {
        const key = saveKey(kind, ref);
        if (!disk.has(key)) disk.set(key, { formatVersion: 1, item: { kind, source: ref.source, rootId: ref.rootId, id: ref.id }, plays: {}, recent: [] });
        return { status: "success", data: structuredClone(disk.get(key)) };
    });
    api.recordResult.mockReset();
    api.recordResult.mockImplementation(async (kind: SingleplayerKind, ref: SingleplayerItemRef, result: ReportedResult) => {
        const key = saveKey(kind, ref);
        const save = disk.get(key) ?? { formatVersion: 1, item: { kind, source: ref.source, rootId: ref.rootId, id: ref.id }, plays: {}, recent: [] };
        const updated = { ...save, ...(kind === "campaign" ? applyResult(config, save, result) : { plays: countPlay(save.plays, result.missionId, result.outcome) }) };
        disk.set(key, updated);
        return { status: "success", data: structuredClone(updated) };
    });
}

const place = () => ({ step: campaignFlow.step, missionId: campaignFlow.missionId, outcome: campaignFlow.outcome });

describe("the campaign flow once a mission's game has closed", () => {
    beforeEach(() => {
        singleplayerActions.clear();
        singleplayerActions.loaded(content);
        singleplayerActions.savesLoaded({ saves: [], unusable: [] });
        Object.assign(campaignFlow, { step: "select", campaign: undefined, tutorial: undefined, missionId: undefined, outcome: undefined, missionTimeMs: undefined });
        settingsActions.changed({ devMode: false });
        fakeMain();
    });

    it("shows the debrief of a mission the player won, its result recorded once, as a result reported by hand does", async () => {
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.start();

        await reportEnded(won("first"));

        expect(place()).toEqual({ step: "debrief", missionId: "first", outcome: "victory" });
        expect(campaignFlow.missionTimeMs).toBe(615_500);
        expect(api.recordResult).toHaveBeenCalledExactlyOnceWith("campaign", line, { missionId: "first", outcome: "victory" });

        // The same place a result reported by hand leads to, from the same start.
        const byGame = place();
        singleplayerActions.savesLoaded({ saves: [], unusable: [] });
        fakeMain();
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.start();
        await campaignFlowLogic.finish("victory");
        expect(place()).toEqual(byGame);
        expect(api.recordResult).toHaveBeenCalledExactlyOnceWith("campaign", expect.objectContaining(line), { missionId: "first", outcome: "victory" });
    });

    it("leads on from a won mission to the next, forgetting the result", async () => {
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.start();
        await reportEnded(won("first"));

        campaignFlowLogic.results();
        campaignFlowLogic.next();

        expect(place()).toEqual({ step: "overview", missionId: "second", outcome: undefined });
        expect(campaignFlow.missionTimeMs).toBeUndefined();
    });

    it("goes straight to the results of a mission the player lost", async () => {
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.start();

        await reportEnded(lost("first"));

        expect(place()).toEqual({ step: "results", missionId: "first", outcome: "failure" });
        expect(campaignFlow.missionTimeMs).toBe(120_000);
        expect(api.recordResult).toHaveBeenCalledExactlyOnceWith("campaign", line, { missionId: "first", outcome: "failure" });
    });

    it("takes the player back to the mission's overview when they left the game unfinished, and records nothing", async () => {
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.start();

        await reportEnded(unfinished("first"));

        expect(place()).toEqual({ step: "overview", missionId: "first", outcome: undefined });
        expect(api.recordResult).not.toHaveBeenCalled();
    });

    it("takes the player back in dev mode too when the game closed unfinished: the start screen reports no result", async () => {
        settingsActions.changed({ devMode: true });
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.start();

        await reportEnded(unfinished("first"));

        expect(place()).toEqual({ step: "overview", missionId: "first", outcome: undefined });
        expect(api.recordResult).not.toHaveBeenCalled();
    });

    it("shows the result of a mission started with none named, which winning it would otherwise move on from", async () => {
        // As an address that names the campaign and the step alone puts the flow.
        Object.assign(campaignFlow, { campaign: { source: "official", rootId: "official", id: "line" }, step: "start" });

        await reportEnded(won("first"));

        expect(place()).toEqual({ step: "debrief", missionId: "first", outcome: "victory" });
    });

    it("shows the result of a mission continued from its overview, and leaves the overview when that game is left unfinished", async () => {
        campaignFlowLogic.open(campaign);

        await reportEnded(unfinished("first"));
        expect(place()).toEqual({ step: "overview", missionId: "first", outcome: undefined });

        await reportEnded(won("first"));
        expect(place()).toEqual({ step: "debrief", missionId: "first", outcome: "victory" });
    });

    it("records the result of a mission that is not the one on show, and stays where it is", async () => {
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.start();

        await reportEnded(won("second"));
        await reportEnded(won("first", { ...line, rootId: "custom" }));
        await reportEnded(unfinished("first", { ...line, id: "another" }));

        expect(place()).toEqual({ step: "start", missionId: "first", outcome: undefined });
        expect(api.recordResult).toHaveBeenCalledTimes(2);
    });

    it("leaves a result already on show alone", async () => {
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.start();
        await reportEnded(lost("first"));

        await reportEnded(won("first"));

        expect(place()).toEqual({ step: "results", missionId: "first", outcome: "failure" });
    });

    it("stays on campaign select, whatever closes", async () => {
        await reportEnded(won("first"));
        await reportEnded(unfinished("first"));

        expect(place()).toEqual({ step: "select", missionId: undefined, outcome: undefined });
    });

    describe("on the tutorial", () => {
        beforeEach(() => {
            campaignFlowLogic.openTutorial("official", "official");
            campaignFlowLogic.showMission("basics");
            campaignFlowLogic.start();
        });

        it("shows the debrief of a tutorial mission the player won", async () => {
            await reportEnded(won("basics", basics));

            expect(place()).toEqual({ step: "debrief", missionId: "basics", outcome: "victory" });
            expect(api.recordResult).toHaveBeenCalledExactlyOnceWith("tutorial", basics, { missionId: "basics", outcome: "victory" });
        });

        it("takes the player back to the tutorial's planet when they left the game unfinished", async () => {
            await reportEnded(unfinished("basics", basics));

            expect(place()).toEqual({ step: "hub", missionId: "basics", outcome: undefined });
        });

        it("stays where it is for another tutorial's game, or a campaign's", async () => {
            await reportEnded(unfinished("combat", { ...basics, id: "combat" }));
            await reportEnded(unfinished("first"));

            expect(place()).toEqual({ step: "start", missionId: "basics", outcome: undefined });
        });
    });
});

// The flow plays the official campaigns. A campaign of the player's own is not part of it.
describe("the campaigns the flow plays", () => {
    const own = { ...campaign, source: "custom", rootId: "custom", id: "own" } as unknown as SingleplayerCampaign;
    const ownRef = { kind: "campaign", source: "custom", rootId: "custom", id: "own" } as const;

    beforeEach(() => {
        singleplayerActions.clear();
        singleplayerActions.loaded({ ...content, campaigns: [own, campaign] } as unknown as SingleplayerContent);
        singleplayerActions.savesLoaded({ saves: [], unusable: [] });
        Object.assign(campaignFlow, { step: "select", campaign: undefined, tutorial: undefined, missionId: undefined, outcome: undefined, missionTimeMs: undefined });
        settingsActions.changed({ devMode: false });
        fakeMain();
    });

    it("lists the official campaigns only", () => {
        expect(campaigns.value.map((listed) => listed.id)).toEqual(["line"]);
    });

    it("has none in an edition whose content holds only the player's own", () => {
        singleplayerActions.loaded({ ...content, campaigns: [own] } as unknown as SingleplayerContent);

        expect(campaigns.value).toEqual([]);
        expect(campaignUnderWay.value).toBeUndefined();
    });

    it("does not take a campaign of the player's own as the one under way, however far it has been played", async () => {
        await reportEnded({ item: ownRef, missionId: "first", result: { outcome: "victory", durationMs: 1000 } });

        expect(campaignUnderWay.value).toBeUndefined();
    });

    it("does not open a campaign of the player's own that the flow is pointed at", () => {
        campaignFlow.campaign = { source: "custom", rootId: "custom", id: "own" };

        expect(currentCampaign.value).toBeUndefined();
    });
});

describe("the campaign under way, which the main menu offers to continue", () => {
    const other = { ...campaign, id: "other" } as unknown as SingleplayerCampaign;
    const saved = (id: string, missionId: string, unusable?: SuspendedMission["unusable"]) =>
        singleplayerActions.suspendedLoaded([{ item: { ...line, id }, missionId, savedAt: "2026-12-17T10:00:00.000Z", ...(unusable ? { unusable } : {}) }]);

    beforeEach(() => {
        singleplayerActions.clear();
        singleplayerActions.loaded({ ...content, campaigns: [campaign, other] } as unknown as SingleplayerContent);
        singleplayerActions.savesLoaded({ saves: [], unusable: [] });
        Object.assign(campaignFlow, { step: "select", campaign: undefined, tutorial: undefined, missionId: undefined, outcome: undefined });
        fakeMain();
    });

    it("is one from its first briefing on, before anything is played", async () => {
        campaignFlowLogic.open(campaign);
        expect(campaignUnderWay.value).toBeUndefined();

        campaignFlowLogic.briefing();
        await vi.waitFor(() => expect(campaignUnderWay.value?.id).toBe("line"));
        expect(api.startSave).toHaveBeenCalledExactlyOnceWith("campaign", expect.objectContaining(line));

        // Its progress is started once.
        campaignFlowLogic.back();
        campaignFlowLogic.briefing();
        expect(api.startSave).toHaveBeenCalledOnce();
    });

    it("goes on to the briefing when the progress can't be saved", async () => {
        api.startSave.mockResolvedValue({ status: "failed", reason: "save_failed" });
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.briefing();
        await vi.waitFor(() => expect(api.startSave).toHaveBeenCalled());

        expect(campaignFlow.step).toBe("briefing");
        expect(campaignUnderWay.value).toBeUndefined();
    });

    it("starts no campaign's progress from a tutorial's briefing", () => {
        campaignFlowLogic.openTutorial("official", "official");
        campaignFlowLogic.showMission("basics");
        campaignFlowLogic.briefing();

        expect(api.startSave).not.toHaveBeenCalled();
    });

    it("is not a finished one, unless a mission of it was left to be continued, which it then opens on", async () => {
        campaignFlowLogic.open(campaign);
        await campaignFlowLogic.finish("victory");
        campaignFlowLogic.next();
        expect(campaignUnderWay.value?.id).toBe("line");
        await campaignFlowLogic.finish("victory");
        expect(campaignUnderWay.value).toBeUndefined();

        saved("line", "first");
        expect(campaignUnderWay.value?.id).toBe("line");
        campaignFlowLogic.open(campaignUnderWay.value!);
        expect(place()).toMatchObject({ step: "overview", missionId: "first" });

        saved("line", "first", "archive_changed");
        expect(campaignUnderWay.value).toBeUndefined();
    });

    it("is the one with a mission to continue before one only started", async () => {
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.briefing();
        await vi.waitFor(() => expect(campaignUnderWay.value?.id).toBe("line"));
        Object.assign(campaignFlow, { step: "select", campaign: undefined });

        saved("other", "first");
        expect(campaignUnderWay.value?.id).toBe("other");
    });
});

describe("a result that couldn't be saved", () => {
    const refuse = (reason: string) => api.recordResult.mockResolvedValue({ status: "failed", reason });

    beforeEach(() => {
        singleplayerActions.clear();
        singleplayerActions.loaded(content);
        singleplayerActions.savesLoaded({ saves: [], unusable: [] });
        Object.assign(campaignFlow, { step: "select", campaign: undefined, tutorial: undefined, missionId: undefined, outcome: undefined, missionTimeMs: undefined, unsaved: undefined });
        fakeMain();
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.start();
    });

    it("is shown with why, also where the save is damaged", async () => {
        refuse("save_failed");
        await reportEnded(won("first"));
        expect(place()).toEqual({ step: "debrief", missionId: "first", outcome: "victory" });
        expect(campaignFlow.unsaved?.error).toBe("lobby.logic.singleplayer.saveFailures.saveFailed");

        campaignFlowLogic.next();
        expect(campaignFlow.unsaved).toBeUndefined();

        refuse("save_unusable");
        campaignFlowLogic.start();
        await reportEnded(lost("first"));
        expect(campaignFlow.unsaved?.error).toBe("lobby.logic.singleplayer.saveFailures.saveUnusable");
    });

    it("is shown with why when reported by hand, on either track", async () => {
        refuse("save_failed");
        await campaignFlowLogic.finish("victory");
        expect(campaignFlow.unsaved?.error).toBe("lobby.logic.singleplayer.saveFailures.saveFailed");

        campaignFlowLogic.toSelect();
        campaignFlowLogic.openTutorial("official", "official");
        campaignFlowLogic.showMission("basics");
        await campaignFlowLogic.finish("victory");
        expect(campaignFlow.unsaved).toMatchObject({ kind: "tutorial", error: "lobby.logic.singleplayer.saveFailures.saveFailed" });
    });

    it("is saved again as it was reported, in a form main can be sent, and then leads on", async () => {
        refuse("save_failed");
        const variables = { convoySaved: true };
        await reportEnded({ ...won("first"), result: { outcome: "victory", durationMs: 1000, variables } });

        await campaignFlowLogic.saveAgain();
        expect(campaignFlow.unsaved).toBeDefined();

        fakeMain();
        await campaignFlowLogic.saveAgain();
        expect(campaignFlow.unsaved).toBeUndefined();
        expect(api.recordResult).toHaveBeenCalledExactlyOnceWith("campaign", line, { missionId: "first", outcome: "victory", variables });
        // A reactive object can't be cloned, which is how it goes to main.
        expect(() => structuredClone(api.recordResult.mock.calls[0][2])).not.toThrow();

        campaignFlowLogic.next();
        expect(place()).toEqual({ step: "overview", missionId: "second", outcome: undefined });
    });

    it("is sent once while it is being saved again, and stays put away if the player moves on meanwhile", async () => {
        refuse("save_failed");
        await reportEnded(won("first"));

        let answer!: (result: unknown) => void;
        api.recordResult.mockReset();
        api.recordResult.mockReturnValue(new Promise((resolve) => (answer = resolve)));
        const saving = campaignFlowLogic.saveAgain();
        await campaignFlowLogic.saveAgain();
        expect(api.recordResult).toHaveBeenCalledOnce();

        campaignFlowLogic.next();
        answer({ status: "failed", reason: "save_failed" });
        await saving;
        expect(campaignFlow).toMatchObject({ unsaved: undefined, savingAgain: false });
    });
});

describe("starting a mission from the beginning over a saved game", () => {
    const saved = (item: SuspendedMission["item"], missionId: string) => singleplayerActions.suspendedLoaded([{ item, missionId, savedAt: "2026-12-17T10:00:00.000Z" }]);

    beforeEach(() => {
        singleplayerActions.clear();
        singleplayerActions.loaded(content);
        singleplayerActions.savesLoaded({ saves: [], unusable: [] });
        singleplayerActions.suspendedLoaded([]);
        Object.assign(campaignFlow, { step: "select", campaign: undefined, tutorial: undefined, missionId: undefined, outcome: undefined, confirmingDiscard: undefined });
    });

    it("starts at once with no saved game to lose", () => {
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.start();

        expect(campaignFlow.step).toBe("start");
        expect(campaignFlow.confirmingDiscard).toBeFalsy();
    });

    it("asks first, whichever mission of the campaign the game was saved in, and starts once confirmed", () => {
        saved(line, "second");
        campaignFlowLogic.openMission(campaign, "first");
        campaignFlowLogic.briefing();
        campaignFlowLogic.start();
        expect(campaignFlow).toMatchObject({ step: "briefing", missionId: "first", confirmingDiscard: true });

        campaignFlowLogic.confirmStart();
        expect(campaignFlow).toMatchObject({ step: "start", missionId: "first", confirmingDiscard: false });
    });

    it("stays where it is when the player cancels", () => {
        saved(line, "first");
        campaignFlowLogic.open(campaign);
        campaignFlowLogic.start();
        campaignFlowLogic.cancelStart();

        expect(campaignFlow).toMatchObject({ step: "overview", missionId: "first", confirmingDiscard: false });
    });

    it("keeps the result on show until a retry is confirmed", () => {
        saved(line, "first");
        campaignFlowLogic.open(campaign);
        Object.assign(campaignFlow, { step: "results", outcome: "failure" });
        campaignFlowLogic.retry();
        expect(place()).toEqual({ step: "results", missionId: "first", outcome: "failure" });

        campaignFlowLogic.confirmStart();
        expect(place()).toEqual({ step: "start", missionId: "first", outcome: undefined });
    });

    it("asks for a tutorial mission only over its own saved game", () => {
        saved(basics, "basics");
        campaignFlowLogic.openTutorial("official", "official");
        campaignFlowLogic.showMission("basics");
        campaignFlowLogic.start();
        expect(campaignFlow).toMatchObject({ step: "briefing", confirmingDiscard: true });
        campaignFlowLogic.cancelStart();

        campaignFlowLogic.showMission("combat");
        campaignFlowLogic.start();
        expect(campaignFlow).toMatchObject({ step: "start", confirmingDiscard: false });
    });
});
