// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MissionPresentations } from "@shared/mission-presentation";
import { sceneData } from "./fixture";

vi.mock("@renderer/store/infos.store", () => ({ infosStore: { branding: undefined as { missions?: MissionPresentations } | undefined } }));

import { withMissionPlaces } from "@renderer/scene3d/mission-places";
import { placementResolver } from "@renderer/scene3d/placements";
import type { PlacementsFile } from "@renderer/scene3d/placements";
import { infosStore } from "@renderer/store/infos.store";

const infos = infosStore as unknown as { branding: { missions?: MissionPresentations } | undefined };
const world = sceneData().world;

// The scene's own table, as the pack's planets/placements.json has it.
const table: PlacementsFile = { home: { body: "alpha", site: "a1" }, camp: { m1: { body: "alpha", site: "a2" }, m2: { body: "alpha", site: "a1" }, "*": { body: "alpha" } } };

const mission = (place?: { planet: string; site?: string }) => ({ place, language: {} });
const at = (missions: MissionPresentations | undefined, site: string) => {
    infos.branding = missions && { missions };

    return placementResolver(world, withMissionPlaces(table))({ shot: "overview", body: "camp", site });
};

// The order a mission's place is looked for in: its mission file, the table's entry for it, its campaign file, the
// table's catch-all for its campaign, and then a free site.
describe("where a mission is, with mission files and the scene's own table of places", () => {
    beforeEach(() => {
        infos.branding = undefined;
    });

    it("is where the table says when there are no mission files, as before", () => {
        expect(withMissionPlaces(table)).toEqual(table);
        expect(at(undefined, "m1")).toEqual({ shot: "overview", body: "alpha", site: "a2" });
        // Not named in the table: on the catch-all's planet.
        expect(at(undefined, "m3").body).toBe("alpha");
    });

    it("is where its mission file says, over the table's entry for it", () => {
        const missions = { camp: { language: {}, missions: { m1: mission({ planet: "beta", site: "b2" }) } } };

        expect(at(missions, "m1")).toEqual({ shot: "overview", body: "beta", site: "b2" });
        // A mission with no file of its own stays where the table has it.
        expect(at(missions, "m2")).toEqual({ shot: "overview", body: "alpha", site: "a1" });
    });

    it("is where the table says, over its campaign file's place", () => {
        const missions = { camp: { place: { planet: "beta" }, language: {}, missions: {} } };

        expect(at(missions, "m1")).toEqual({ shot: "overview", body: "alpha", site: "a2" });
    });

    it("is on its campaign file's planet, over the table's catch-all, when nothing names the mission", () => {
        const missions = { camp: { place: { planet: "beta" }, language: {}, missions: {} } };

        expect(at(missions, "m3").body).toBe("beta");
    });

    it("falls to the catch-all, not to the table's entry, when its mission file names a planet the world does not have", () => {
        const nowhere = { camp: { language: {}, missions: { m1: mission({ planet: "nowhere", site: "x" }) } } };
        expect(at(nowhere, "m1").body).toBe("alpha");

        const elsewhere = { camp: { place: { planet: "beta" }, language: {}, missions: { m1: mission({ planet: "nowhere" }) } } };
        expect(at(elsewhere, "m1").body).toBe("beta");
    });

    it("keeps home where the table has it", () => {
        infos.branding = { missions: { camp: { place: { planet: "beta" }, language: {}, missions: { m1: mission({ planet: "beta" }) } } } };

        expect(placementResolver(world, withMissionPlaces(table))({ shot: "landing", body: "home" })).toEqual({ shot: "landing", body: "alpha", site: "a1" });
    });

    it("places a campaign the table does not know from the mission files alone", () => {
        infos.branding = { missions: { other: { language: {}, missions: { first: mission({ planet: "beta", site: "b1" }) } } } };

        expect(placementResolver(world, withMissionPlaces({} as PlacementsFile))({ shot: "briefing", body: "other", site: "first" })).toEqual({ shot: "briefing", body: "beta", site: "b1" });
    });
});
