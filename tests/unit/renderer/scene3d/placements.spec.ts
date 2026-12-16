// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";
import { placementResolver } from "@renderer/scene3d/placements";
import { plainPath } from "@renderer/scene3d/paths";
import { sceneData } from "./fixture";

const world = sceneData().world;

describe("placement resolver", () => {
    it("puts home where the file says, and on the world's home without a file entry", () => {
        expect(placementResolver(world, { home: { body: "beta", site: "b2" } })({ shot: "landing", body: "home" })).toEqual({ shot: "landing", body: "beta", site: "b2" });
        // With no site named, a body with sites is looked at through its first.
        expect(placementResolver(world, {})({ shot: "landing", body: "home" })).toEqual({ shot: "landing", body: "alpha", site: "a1" });
    });

    it("maps a campaign's missions one by one, and its other missions with the catch-all", () => {
        const resolve = placementResolver(world, { "camp-1": { m1: { body: "beta", site: "b2" }, "*": { body: "alpha" } } });

        expect(resolve({ shot: "overview", body: "camp-1", site: "m1" })).toEqual({ shot: "overview", body: "beta", site: "b2" });
        // Unnamed missions stay on the catch-all's planet, taking its sites in turn.
        expect(resolve({ shot: "overview", body: "camp-1", site: "m2" })).toEqual({ shot: "overview", body: "alpha", site: "a1" });
        expect(resolve({ shot: "briefing", body: "camp-1", site: "m3" })).toEqual({ shot: "briefing", body: "alpha", site: "a2" });
        // A shot with no site looks at the catch-all's planet.
        expect(resolve({ shot: "hub", body: "camp-1" })).toEqual({ shot: "hub", body: "alpha", site: "a1" });
    });

    it("spreads what the file does not cover over the planets with sites, in the order first asked, and keeps to it", () => {
        const resolve = placementResolver(world, {});
        const first = resolve({ shot: "overview", body: "new", site: "x" });
        const second = resolve({ shot: "overview", body: "new", site: "y" });

        expect(first).toEqual({ shot: "overview", body: "alpha", site: "a1" });
        expect(second).toEqual({ shot: "overview", body: "beta", site: "b1" });
        // The same mission again lands where it did, whatever the shot.
        expect(resolve({ shot: "briefing", body: "new", site: "x" })).toEqual({ shot: "briefing", body: "alpha", site: "a1" });
    });

    it("ignores entries that name a body or site the world does not have", () => {
        const resolve = placementResolver(world, { home: { body: "nowhere" }, c: { m: { body: "beta", site: "zz" } } });

        expect(resolve({ shot: "landing", body: "home" }).body).toBe("alpha");
        expect(resolve({ shot: "overview", body: "c", site: "m" })).toEqual({ shot: "overview", body: "beta", site: "b1" });
    });

    it("never leaves a placement without a place", () => {
        const resolve = placementResolver(world, { odd: "text" as never });
        for (const body of ["odd", "tutorial:root", "home"]) {
            const place = resolve({ shot: "overview", body, site: "m" });
            expect(world.bodies.some((b) => b.id === place.body)).toBe(true);
        }
    });
});

describe("plain paths in the planets folder", () => {
    it("takes plain names and refuses steps up, absolute paths and odd characters", () => {
        expect(plainPath("world.json")).toBe(true);
        expect(plainPath("some-planet/planet.json")).toBe(true);
        for (const bad of ["", "../theme.json", "a/../../b", "/etc/passwd", "a\\b", "a//b", ".", "x?y"]) expect(plainPath(bad)).toBe(false);
    });
});
