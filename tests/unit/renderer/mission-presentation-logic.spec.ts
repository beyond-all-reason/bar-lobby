// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readMissionPresentations } from "@main/config/mission-presentation";
import { toBarUrl } from "@shared/bar-url";
import type { MissionPresentations } from "@shared/mission-presentation";

// Reactive, as the real store is: the logic's answers follow it.
vi.mock("@renderer/store/infos.store", async () => {
    const { reactive } = await vi.importActual<typeof import("vue")>("vue");
    return { infosStore: reactive({ branding: undefined as Record<string, unknown> | undefined }) };
});
vi.mock("@renderer/logic/theme", () => ({ themeLogic: { setEnabled: vi.fn() } }));

import { brandingLogic } from "@renderer/logic/branding";
import { missionPresentationLogic, presentMission } from "@renderer/logic/mission-presentation";
import { infosStore } from "@renderer/store/infos.store";

// The tiny pack of tests/fixtures, as main reads it and hands it over.
const PACK = path.resolve(__dirname, "../../fixtures/branding-pack");
const inPack = (...steps: string[]) => toBarUrl(path.join(PACK, "missions", ...steps));
const missions = readMissionPresentations(PACK, { info: () => undefined, warn: () => undefined }) as MissionPresentations;
const campaign = missions["sample-campaign"];

const infos = infosStore as unknown as { branding: Record<string, unknown> | undefined };
const pack = { backgrounds: [], intro: [], fonts: [], textures: [], missions };

describe("presentMission", () => {
    it("puts every text in the language asked for, and keeps each file's URL", () => {
        expect(presentMission(campaign.missions.mission01, campaign.language, "en")).toEqual({
            briefing: {
                lines: [
                    { name: "Sample Commander", line: "We land at dawn.", speaker: "commander", portraitUrl: inPack("_shared", "portrait-commander.svg") },
                    {
                        name: "Sample Scout",
                        line: "The ridge is clear.",
                        speaker: "scout",
                        portraitUrl: inPack("sample-campaign", "portraits", "scout.svg"),
                        pictureUrl: inPack("sample-campaign", "mission01", "ridge.svg"),
                    },
                    { name: "Sample Engineer", line: "Then we hold it.", speaker: "engineer", portraitUrl: inPack("sample-campaign", "mission01", "engineer.svg") },
                ],
                objectives: ["Take the ridge", "Hold it until relieved"],
                intel: { pictureUrl: inPack("sample-campaign", "mission01", "intel.svg"), caption: "Sample ridge, north face" },
                arsenal: [{ name: "Sample Tank", iconUrl: inPack("_shared", "unit.svg") }, { name: "Sample Scout Car" }],
            },
            debrief: {
                lines: [
                    { name: "Sample Commander", line: "The ridge is ours.", speaker: "commander", portraitUrl: inPack("_shared", "portrait-commander.svg") },
                    { name: "Sample Scout", line: "No one followed us.", speaker: "scout", portraitUrl: inPack("sample-campaign", "portraits", "scout.svg") },
                ],
                battleReport: { pictureUrl: inPack("sample-campaign", "mission01", "report.svg"), caption: "After the assault" },
            },
            results: { codex: [{ kind: "Unit", name: "Sample Tank", iconUrl: inPack("_shared", "unit.svg") }, { name: "Sample ridge" }], defeatTip: "Build radar before you advance." },
        });
    });

    it("takes a text from the mission's language files, then its campaign's, then English, then as written", () => {
        const french = presentMission(campaign.missions.mission01, campaign.language, "fr").briefing!;

        // The mission's own French, and the campaign's French for the cast.
        expect(french.lines[0]).toMatchObject({ name: "Commandant d'exemple", line: "Nous atterrissons à l'aube." });
        // A key with no French: English.
        expect(french.objectives[0]).toBe("Take the ridge");
        // The words themselves, which no language file has: as written, in every language.
        expect(french.lines[1]).toMatchObject({ name: "Sample Scout", line: "The ridge is clear." });
        expect(french.objectives[1]).toBe("Hold it until relieved");
    });

    it("falls back from a regional language to its base language", () => {
        expect(presentMission(campaign.missions.mission01, campaign.language, "fr-CA").briefing!.lines[0].line).toBe("Nous atterrissons à l'aube.");
        expect(presentMission(campaign.missions.mission01, campaign.language, "de").briefing!.lines[0].line).toBe("We land at dawn.");
    });

    it("has only the parts the mission has", () => {
        expect(presentMission(campaign.missions.mission02, campaign.language, "en")).toEqual({ briefing: { lines: [], objectives: ["Reach the far shore"], arsenal: [] } });
        expect(presentMission(campaign.missions.missionA, campaign.language, "en")).toEqual({});
    });
});

describe("missionPresentationLogic", () => {
    beforeEach(() => {
        infos.branding = pack;
        brandingLogic.setBrandedMode(true);
    });

    it("gives a mission's presentation by its campaign and its own id", () => {
        expect(missionPresentationLogic.of("sample-campaign", "mission02", "en")).toEqual({ briefing: { lines: [], objectives: ["Reach the far shore"], arsenal: [] } });
        expect(missionPresentationLogic.of("sample-campaign", "mission01", "fr")?.briefing?.lines[0].line).toBe("Nous atterrissons à l'aube.");
        expect(missionPresentationLogic.count()).toBe(3);
    });

    it("has nothing for a mission or a campaign the pack does not cover, or with no mission on show", () => {
        expect(missionPresentationLogic.of("sample-campaign", "finalMission", "en")).toBeUndefined();
        expect(missionPresentationLogic.of("second-campaign", "mission01", "en")).toBeUndefined();
        expect(missionPresentationLogic.of(undefined, "mission01", "en")).toBeUndefined();
        expect(missionPresentationLogic.of("sample-campaign", undefined, "en")).toBeUndefined();
    });

    it("never takes an id for something every object has", () => {
        for (const id of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
            expect(missionPresentationLogic.of(id, "mission01", "en")).toBeUndefined();
            expect(missionPresentationLogic.of("sample-campaign", id, "en")).toBeUndefined();
        }
    });

    it("has nothing in unbranded mode, or without a pack", () => {
        brandingLogic.setBrandedMode(false);
        expect(brandingLogic.has("missions")).toBe(false);
        expect(missionPresentationLogic.of("sample-campaign", "mission01", "en")).toBeUndefined();
        expect(missionPresentationLogic.count()).toBe(0);

        brandingLogic.setBrandedMode(true);
        expect(brandingLogic.has("missions")).toBe(true);
        infos.branding = { ...pack, missions: undefined };
        expect(brandingLogic.has("missions")).toBe(false);
        expect(missionPresentationLogic.of("sample-campaign", "mission01", "en")).toBeUndefined();
    });

    it("counts a pack with nothing but mission presentations as a pack", () => {
        expect(brandingLogic.packInstalled.value).toBe(true);
        infos.branding = { ...pack, missions: {} };
        expect(brandingLogic.packInstalled.value).toBe(false);
    });
});
