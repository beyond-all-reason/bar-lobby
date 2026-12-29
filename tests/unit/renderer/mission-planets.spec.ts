// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Which planet a mission is on without the planet scene: from the pack's table of places, the pack's mission files,
// or both, and only ever a plain id. The pack here is made up.

import { flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Reactive, as the real store is: the logic's answers follow it.
vi.mock("@renderer/store/infos.store", async () => {
    const { reactive } = await vi.importActual<typeof import("vue")>("vue");
    return { infosStore: reactive({ branding: undefined as Record<string, unknown> | undefined }) };
});
vi.mock("@renderer/logic/theme", () => ({ themeLogic: { setEnabled: vi.fn() } }));

import { brandingLogic } from "@renderer/logic/branding";
import { missionPlanetLogic, parsePlacesTable, PLACES_TABLE_MAX_LENGTH, planetOfMission } from "@renderer/logic/mission-planets";
import { infosStore } from "@renderer/store/infos.store";
import { toBarUrl } from "@shared/bar-url";

const infos = infosStore as unknown as { branding: Record<string, unknown> | undefined };

const BASE = toBarUrl("/install/assets/branding/planets/");
const TABLE = {
    home: { body: "sample-home", site: "landing" },
    "sample-campaign": { first: { body: "sample-rock", site: "a" }, second: { body: "sample-ice" }, "*": { body: "sample-rock" } },
    "other-campaign": { first: { body: "sample-ice" } },
};
const picture = (planet: string) => toBarUrl(`/install/assets/branding/textures/pearl-${planet}.png`);
const pack = (more: Record<string, unknown> = {}) => ({ backgrounds: [], intro: [], fonts: [], textures: [picture("sample-rock"), picture("sample-gas")], planets: BASE, ...more });

// What the pack's table of places is fetched as. Each test says what is there.
const fetched = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const serve = (table: unknown) => fetched.mockImplementation(async () => new Response(typeof table === "string" ? table : JSON.stringify(table)));

beforeEach(async () => {
    vi.stubGlobal("fetch", fetched);
    fetched.mockReset();
    serve(TABLE);
    brandingLogic.setBrandedMode(true);
    infos.branding = undefined;
    await flushPromises();
});

afterEach(() => vi.unstubAllGlobals());

describe("planetOfMission", () => {
    it("gives a mission's own planet, or else the one for any mission of its track", () => {
        expect(planetOfMission(TABLE, "sample-campaign", "second")).toBe("sample-ice");
        expect(planetOfMission(TABLE, "sample-campaign", "third")).toBe("sample-rock");
        expect(planetOfMission(TABLE, "other-campaign", "first")).toBe("sample-ice");
    });

    it("takes only a plain id for a planet", () => {
        for (const body of ["../secret", "a/b", "a b", "", "-a", "a".repeat(65), "a;b", 7, null, { id: "a" }]) {
            expect(planetOfMission({ track: { mission: { body } } }, "track", "mission")).toBeUndefined();
        }
        expect(planetOfMission({ track: { mission: { body: "Sample_rock-2" } } }, "track", "mission")).toBe("Sample_rock-2");
        // A mission whose own entry cannot be used takes the track's.
        expect(planetOfMission({ track: { mission: { body: "a/b" }, "*": { body: "sample-rock" } } }, "track", "mission")).toBe("sample-rock");
    });
});

describe("parsePlacesTable", () => {
    it("reads a table, and gives an empty one for anything else", () => {
        expect(parsePlacesTable(JSON.stringify(TABLE))).toEqual(TABLE);
        for (const text of ["", "not json", "[]", "null", '"text"', "7"]) expect(parsePlacesTable(text)).toEqual({});
        expect(parsePlacesTable(`{"track":{"mission":{"body":"${"a".repeat(PLACES_TABLE_MAX_LENGTH)}"}}}`)).toEqual({});
    });
});

describe("the planet of a mission, from the pack", () => {
    it("is none without a pack, and nothing is fetched", () => {
        expect(missionPlanetLogic.of("sample-campaign", "first")).toBeUndefined();
        expect(fetched).not.toHaveBeenCalled();
    });

    it("comes from the table of places in the pack's planets folder", async () => {
        infos.branding = pack();
        await flushPromises();

        expect(fetched).toHaveBeenCalledTimes(1);
        expect(fetched.mock.calls[0][0]).toBe(`${BASE}placements.json`);
        expect(missionPlanetLogic.of("sample-campaign", "second")).toBe("sample-ice");
        expect(missionPlanetLogic.of("sample-campaign", "third")).toBe("sample-rock");
        expect(missionPlanetLogic.of(undefined, "first")).toBeUndefined();
    });

    it("takes a mission file's place over the table's, and a campaign file's place for its other missions", async () => {
        infos.branding = pack({
            missions: { "sample-campaign": { place: { planet: "sample-gas" }, language: {}, missions: { first: { place: { planet: "sample-ice", site: "b" }, language: {} } } } },
        });
        await flushPromises();

        expect(missionPlanetLogic.of("sample-campaign", "first")).toBe("sample-ice");
        // The table still names the second mission's planet; only its entry for any mission is replaced.
        expect(missionPlanetLogic.of("sample-campaign", "second")).toBe("sample-ice");
        expect(missionPlanetLogic.of("sample-campaign", "third")).toBe("sample-gas");
    });

    it("is none while a table cannot be fetched, and none in unbranded mode", async () => {
        fetched.mockImplementation(async () => {
            throw new Error("no such file");
        });
        infos.branding = pack();
        await flushPromises();
        expect(missionPlanetLogic.of("sample-campaign", "first")).toBeUndefined();

        infos.branding = undefined;
        await flushPromises();
        serve(TABLE);
        infos.branding = pack();
        await flushPromises();
        expect(missionPlanetLogic.of("sample-campaign", "first")).toBe("sample-rock");

        brandingLogic.setBrandedMode(false);
        await flushPromises();
        expect(missionPlanetLogic.of("sample-campaign", "first")).toBeUndefined();
    });
});
