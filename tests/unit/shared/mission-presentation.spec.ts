// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";
import { countMissionPresentations, mergeMissionPlaces, parseAssetReference, type MissionPresentations } from "@shared/mission-presentation";

const mission = (place?: { planet: string; site?: string }) => ({ place, language: {} });
// What main hands over, written out in full: the functions here read less of it than there is.
const handed = (presentations: MissionPresentations) => presentations;

describe("parseAssetReference", () => {
    it("tells a path from the file's own folder from one from the top of the pack", () => {
        expect(parseAssetReference("intel.png")).toEqual({ fromPack: false, segments: ["intel.png"] });
        expect(parseAssetReference("art/night shots/intel.png")).toEqual({ fromPack: false, segments: ["art", "night shots", "intel.png"] });
        expect(parseAssetReference("pack:missions/_shared/portrait.svg")).toEqual({ fromPack: true, segments: ["missions", "_shared", "portrait.svg"] });
    });
});

describe("countMissionPresentations", () => {
    it("counts the missions of every campaign, and none without a pack", () => {
        expect(countMissionPresentations(undefined)).toBe(0);
        expect(countMissionPresentations(handed({ a: { language: {}, missions: { m1: mission(), m2: mission() } }, b: { language: {}, missions: { m1: mission() } } }))).toBe(3);
    });
});

describe("mergeMissionPlaces", () => {
    // The planet scene's own table, as the pack's planets/placements.json has it.
    const table = {
        home: { body: "alpha", site: "a1" },
        "sample-campaign": { mission01: { body: "alpha", site: "a1" }, mission02: { body: "alpha", site: "a2" }, "*": { body: "alpha" } },
        "second-campaign": { first: { body: "beta", site: "b1" } },
    };

    it("gives the table back as it is when no mission file names a place", () => {
        expect(mergeMissionPlaces(table, undefined)).toEqual(table);
        expect(mergeMissionPlaces(table, {})).toEqual(table);
        expect(mergeMissionPlaces(table, handed({ "sample-campaign": { language: {}, missions: { mission01: mission() } } }))).toEqual(table);
    });

    it("lets a mission file's place replace the table's entry for that mission, and keeps the campaign's other entries", () => {
        const presentations: MissionPresentations = { "sample-campaign": { language: {}, missions: { mission01: mission({ planet: "beta", site: "b2" }), missionA: mission({ planet: "beta" }) } } };

        expect(mergeMissionPlaces(table, presentations)).toEqual({
            ...table,
            "sample-campaign": { mission01: { body: "beta", site: "b2" }, mission02: { body: "alpha", site: "a2" }, missionA: { body: "beta" }, "*": { body: "alpha" } },
        });
    });

    it("lets a campaign file's place replace the table's catch-all for that campaign", () => {
        const presentations: MissionPresentations = { "sample-campaign": { place: { planet: "beta" }, language: {}, missions: {} } };

        expect(mergeMissionPlaces(table, presentations)["sample-campaign"]).toEqual({ mission01: { body: "alpha", site: "a1" }, mission02: { body: "alpha", site: "a2" }, "*": { body: "beta" } });
    });

    it("adds a campaign the table does not have", () => {
        const presentations: MissionPresentations = { "third-campaign": { place: { planet: "beta" }, language: {}, missions: { first: mission({ planet: "alpha", site: "a2" }) } } };

        expect(mergeMissionPlaces(table, presentations)).toEqual({ ...table, "third-campaign": { first: { body: "alpha", site: "a2" }, "*": { body: "beta" } } });
        expect(mergeMissionPlaces({}, presentations)).toEqual({ "third-campaign": { first: { body: "alpha", site: "a2" }, "*": { body: "beta" } } });
    });

    it("leaves the table it was given unchanged", () => {
        const before = JSON.stringify(table);
        mergeMissionPlaces(table, handed({ "sample-campaign": { place: { planet: "beta" }, language: {}, missions: { mission01: mission({ planet: "beta" }) } } }));

        expect(JSON.stringify(table)).toBe(before);
    });

    it("never takes the home entry, a catch-all or the prototype from a folder's name", () => {
        const presentations: MissionPresentations = {
            home: { place: { planet: "beta" }, language: {}, missions: { mission01: mission({ planet: "beta" }) } },
            "sample-campaign": { language: {}, missions: { "*": mission({ planet: "beta" }) } },
        };

        expect(mergeMissionPlaces(table, presentations)).toEqual(table);
        const polluted = mergeMissionPlaces(table, JSON.parse('{ "__proto__": { "language": {}, "missions": { "m": { "place": { "planet": "beta" } } } } }'));
        expect(Object.getPrototypeOf(polluted)).toBe(Object.prototype);
        expect(polluted).toEqual(table);
    });

    it("builds a campaign's entry afresh when the table's is not a table of missions", () => {
        const presentations: MissionPresentations = { odd: { language: {}, missions: { m1: mission({ planet: "beta" }) } } };

        expect(mergeMissionPlaces({ odd: "text" }, presentations)).toEqual({ odd: { m1: { body: "beta" } } });
        expect(mergeMissionPlaces({ odd: { body: "alpha" } }, presentations)).toEqual({ odd: { m1: { body: "beta" } } });
    });
});
