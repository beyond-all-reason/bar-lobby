// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it } from "vitest";
import { planetDirector } from "@renderer/scene3d/director";
import { validate } from "@renderer/scene3d/rig";
import { sceneData } from "./fixture";

const placements = { home: { body: "alpha", site: "a1" }, camp: { m1: { body: "alpha", site: "a2" }, m2: { body: "beta", site: "b1" } } };
const report = () => planetDirector.report.value;

/** Run frames until the camera is at rest, or give up. Returns the phases seen along the way. */
function runToRest(most = 4000): string[] {
    const seen: string[] = [];
    for (let i = 0; i < most && report().phase !== "arrived"; i++) {
        planetDirector.frame(1 / 30);
        if (seen.at(-1) !== report().phase) seen.push(report().phase);
    }
    return seen;
}

function load(active = "curves") {
    planetDirector.useLoaded({ base: "bar://pack/planets/", data: sceneData(active), placements, planets: [] });
}

describe("planet director", () => {
    beforeEach(() => load());

    it("accepts the test world as usable data", () => {
        expect(validate(sceneData())).toEqual([]);
        expect(validate(sceneData("flyto"))).toEqual([]);
    });

    it("lights a shot from the sun the shot names, and the rest from the scene's usual", () => {
        const sunAt = (shot: string) => {
            planetDirector.show({ shot, body: "camp", site: "m2" }, { cut: true });
            return planetDirector.frame(0)!.sun;
        };
        const usual = sunAt("overview");
        expect(sunAt("drop")).toEqual(usual);

        const data = sceneData();
        data.shots.shots.drop.sun = { height: 10, bearing: -90 };
        planetDirector.useLoaded({ base: "bar://pack/planets/", data, placements, planets: [] });
        const low = sunAt("drop");
        // The same place, lit from elsewhere: a unit direction that is not the usual one.
        expect(Math.hypot(...low)).toBeCloseTo(1, 6);
        expect(Math.hypot(low[0] - usual[0], low[1] - usual[1], low[2] - usual[2])).toBeGreaterThan(0.5);
        // A shot that names only one of the two keeps the usual other, and the shots that name none are untouched.
        data.shots.shots.drop.sun = { height: 10 };
        planetDirector.useLoaded({ base: "bar://pack/planets/", data, placements, planets: [] });
        expect(sunAt("drop")).not.toEqual(low);
        expect(sunAt("overview")).toEqual(usual);
    });

    it("refuses a shot whose sun is not a height and a bearing", () => {
        const bad = (sun: unknown) => {
            const data = sceneData();
            (data.shots.shots.drop as { sun?: unknown }).sun = sun;
            return validate(data);
        };
        expect(bad({ height: 12, bearing: 70 })).toEqual([]);
        expect(bad({ height: 12 })).toEqual([]);
        expect(bad({ height: 120 })).toHaveLength(1);
        expect(bad({ bearing: "west" })).toHaveLength(1);
        expect(bad(12)).toHaveLength(1);
    });

    it("cuts straight to a placement", () => {
        planetDirector.show({ shot: "overview", body: "camp", site: "m2" }, { cut: true });

        expect(report()).toEqual({ to: { shot: "overview", body: "camp", site: "m2" }, phase: "arrived", approach: 1, travelling: false });
        expect(planetDirector.frame(0)?.camera.ftl).toBe(0);
    });

    it.each(["curves", "flyto"])("plays a trip to another planet in the %s style, through faster-than-light, and arrives", (style) => {
        load(style);
        planetDirector.show({ shot: "landing", body: "home" }, { cut: true });
        planetDirector.show({ shot: "overview", body: "camp", site: "m2" });

        expect(report().phase).toBe("moving");
        expect(planetDirector.busy.value).toBe(true);
        let ftl = 0;
        for (let i = 0; i < 4000 && report().phase !== "arrived"; i++) ftl = Math.max(ftl, planetDirector.frame(1 / 30)?.camera.ftl ?? 0);

        expect(ftl).toBeGreaterThan(0.99);
        expect(report().phase).toBe("arrived");
        expect(report().to).toEqual({ shot: "overview", body: "camp", site: "m2" });
    });

    it("reports arriving once faster-than-light is over, before it has arrived", () => {
        planetDirector.show({ shot: "landing", body: "home" }, { cut: true });
        planetDirector.show({ shot: "overview", body: "camp", site: "m2" });

        expect(runToRest()).toEqual(["moving", "arriving", "arrived"]);
    });

    it("holds in faster-than-light until asked again without the hold", () => {
        planetDirector.show({ shot: "landing", body: "home" }, { cut: true });
        planetDirector.show({ shot: "overview", body: "camp", site: "m2" }, { hold: true });
        for (let i = 0; i < 4000 && report().phase !== "held"; i++) planetDirector.frame(1 / 30);

        expect(report().phase).toBe("held");
        const held = planetDirector.frame(1 / 30)!.camera;
        expect(held.ftl).toBeGreaterThan(0.99);
        // Time passes and the camera does not move, but its effects clock does.
        const later = planetDirector.frame(5)!.camera;
        expect(later.pos).toEqual(held.pos);
        expect(later.t).toBeGreaterThan(held.t);

        planetDirector.show({ shot: "overview", body: "camp", site: "m2" });
        expect(runToRest()).toContain("arriving");
        expect(report().phase).toBe("arrived");
    });

    it("measures the push-in from 0 to 1 by the camera's distance", () => {
        planetDirector.show({ shot: "overview", body: "camp", site: "m1" }, { cut: true });
        planetDirector.show({ shot: "drop", body: "camp", site: "m1" });

        expect(report().approach).toBe(0);
        let last = 0;
        for (let i = 0; i < 4000 && report().phase !== "arrived"; i++) {
            planetDirector.frame(1 / 30);
            expect(report().approach).toBeGreaterThanOrEqual(last - 1e-6);
            last = report().approach;
        }
        expect(report().approach).toBe(1);
    });

    it("re-aims a trip in flight, and the last request wins", () => {
        planetDirector.show({ shot: "landing", body: "home" }, { cut: true });
        planetDirector.show({ shot: "overview", body: "camp", site: "m2" });
        for (let i = 0; i < 30; i++) planetDirector.frame(1 / 30);
        planetDirector.show({ shot: "overview", body: "camp", site: "m1" });
        runToRest();

        expect(report().to).toEqual({ shot: "overview", body: "camp", site: "m1" });
    });

    it("waits for the data before going anywhere, then cuts to the last request", async () => {
        planetDirector.forget();
        planetDirector.show({ shot: "overview", body: "camp", site: "m2" });
        expect(report().phase).toBe("moving");

        load();
        planetDirector.show({ shot: "overview", body: "camp", site: "m2" }, { cut: true });
        expect(report().phase).toBe("arrived");
    });

    it("takes tuned camera styles for the next move, and refuses ones it could not plan with", () => {
        const framesFor = () => {
            planetDirector.show({ shot: "landing", body: "home" }, { cut: true });
            planetDirector.show({ shot: "overview", body: "camp", site: "m2" });
            let frames = 0;
            for (; frames < 8000 && report().phase !== "arrived"; frames++) planetDirector.frame(1 / 30);
            return frames;
        };
        const before = framesFor();

        // Copies: the fixture's styles are the same objects every time, and the director holds them.
        const slower = structuredClone(sceneData().styles);
        const curve = slower.styles.find((style) => style.id === slower.active)!.curve!;
        curve.pace /= 4;
        expect(planetDirector.setStyles(slower)).toEqual([]);
        expect(framesFor()).toBeGreaterThan(before);

        const broken = structuredClone(sceneData().styles);
        broken.styles.find((style) => style.id === broken.active)!.curve!.pace = 0;
        expect(planetDirector.setStyles(broken)).not.toEqual([]);
        // The refused styles were not taken: the move is as slow as the last ones set.
        expect(framesFor()).toBeGreaterThan(before);
    });

    it("re-plans the move in flight when its style is tuned, and still arrives where it was going", () => {
        planetDirector.show({ shot: "landing", body: "home" }, { cut: true });
        planetDirector.show({ shot: "overview", body: "camp", site: "m2" });
        for (let i = 0; i < 60; i++) planetDirector.frame(1 / 30);
        expect(report().phase).not.toBe("arrived");
        const before = planetDirector.frame(0)!.camera.pos;

        const slower = structuredClone(sceneData().styles);
        slower.styles.find((style) => style.id === slower.active)!.curve!.pace /= 4;
        expect(planetDirector.setStyles(slower)).toEqual([]);
        planetDirector.restyle();

        // It carries on from where the camera was, not from the start.
        const after = planetDirector.frame(0)!.camera.pos;
        expect(Math.hypot(after[0] - before[0], after[1] - before[1], after[2] - before[2])).toBeLessThan(1e-6);
        expect(planetDirector.frame(0)!.style.curve!.pace).toBe(slower.styles.find((style) => style.id === slower.active)!.curve!.pace);
        runToRest(12000);
        expect(report()).toEqual({ to: { shot: "overview", body: "camp", site: "m2" }, phase: "arrived", approach: 1, travelling: false });

        // The move to play again is still the whole one.
        planetDirector.replay();
        expect(report().phase).toBe("moving");
    });

    it("marks the site of the mission asked for, and none for a placement that names no site", () => {
        planetDirector.show({ shot: "landing", body: "home" }, { cut: true });
        expect(planetDirector.frame(0)?.site).toBeNull();

        planetDirector.show({ shot: "overview", body: "camp", site: "m2" }, { cut: true });
        expect(planetDirector.frame(0)?.site).toBe("beta/b1");
    });

    it("plays the last move again from where it set off", () => {
        planetDirector.show({ shot: "landing", body: "home" }, { cut: true });
        planetDirector.show({ shot: "overview", body: "camp", site: "m2" });
        runToRest();
        expect(report().phase).toBe("arrived");

        planetDirector.replay();

        expect(report().phase).toBe("moving");
        runToRest();
        expect(report()).toEqual({ to: { shot: "overview", body: "camp", site: "m2" }, phase: "arrived", approach: 1, travelling: false });
    });

    describe("ending a move without playing it", () => {
        const landing = { shot: "landing", body: "home" };
        const far = { shot: "overview", body: "camp", site: "m2" };
        const near = { shot: "overview", body: "camp", site: "m1" };
        const camera = () => planetDirector.frame(0)!.camera;
        const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

        /** Where the frames leave the camera after the trip from the landing shot. */
        function playedTo(to: typeof far) {
            load();
            planetDirector.show(landing, { cut: true });
            planetDirector.show(to);
            runToRest();
            const at = camera();
            load();
            planetDirector.show(landing, { cut: true });
            return at;
        }

        it("arrives at once, with no frame, where the frames would have left the camera", () => {
            const played = playedTo(far);
            planetDirector.show(far);
            expect(report().phase).toBe("moving");

            planetDirector.skip();

            expect(report()).toEqual({ to: far, phase: "arrived", approach: 1, travelling: false });
            expect(planetDirector.busy.value).toBe(false);
            expect(apart(camera().pos, played.pos)).toBeLessThan(1e-9);
            expect(apart(camera().target, played.target)).toBeLessThan(1e-9);
            expect(camera().ftl).toBe(0);
        });

        it("arrives from the middle of a move, and the frames that come after neither move the camera nor play it again", () => {
            const played = playedTo(far);
            planetDirector.show(far);
            for (let i = 0; i < 30; i++) planetDirector.frame(1 / 30);
            expect(report().phase).not.toBe("arrived");

            planetDirector.skip();
            expect(report().phase).toBe("arrived");
            expect(apart(camera().pos, played.pos)).toBeLessThan(1e-9);

            // The first frame back is as long as the canvas lets a frame be, and many follow.
            const seen = new Set<string>();
            for (const seconds of [0, 0.1, ...Array<number>(300).fill(1 / 30)]) {
                const after = planetDirector.frame(seconds)!;
                seen.add(report().phase);
                expect(apart(after.camera.pos, played.pos)).toBeLessThan(1e-9);
                expect(after.bound).toBeNull();
            }
            expect([...seen]).toEqual(["arrived"]);
        });

        it("does nothing at rest", () => {
            planetDirector.show(far, { cut: true });
            const before = camera();

            planetDirector.skip();

            expect(report()).toEqual({ to: far, phase: "arrived", approach: 1, travelling: false });
            expect(camera()).toEqual(before);
        });

        it("takes a held trip only as far as its hold, where it waits until asked again without the hold", () => {
            planetDirector.show(landing, { cut: true });
            planetDirector.show(far, { hold: true });
            expect(report().phase).toBe("moving");

            planetDirector.skip();

            expect(report().phase).toBe("held");
            const held = camera();
            expect(held.ftl).toBeGreaterThan(0.99);
            // Ending it again does not let go of the hold, and neither do frames.
            planetDirector.skip();
            planetDirector.frame(5);
            expect(report().phase).toBe("held");
            expect(camera().pos).toEqual(held.pos);

            planetDirector.show(far);
            expect(report().phase).toBe("moving");
            planetDirector.skip();
            expect(report()).toEqual({ to: far, phase: "arrived", approach: 1, travelling: false });
        });

        it("plays the rest of a held trip from its hold when frames come back before it is let go", () => {
            planetDirector.show(landing, { cut: true });
            planetDirector.show(far, { hold: true });
            planetDirector.skip();
            const held = planetDirector.progress.value;

            planetDirector.show(far);
            planetDirector.frame(1 / 30);

            // On from the hold: not from the start again, and not straight to the end.
            expect(planetDirector.progress.value).toBeGreaterThan(held);
            expect(planetDirector.progress.value).toBeLessThan(1);
            expect(runToRest()).toEqual(["moving", "arriving", "arrived"]);
        });

        it("leaves a trip that is held before it sets off where it is", () => {
            planetDirector.show(near, { cut: true });
            planetDirector.show({ shot: "drop", body: "camp", site: "m1" }, { hold: true });
            expect(report().phase).toBe("held");
            const before = camera();

            planetDirector.skip();

            expect(report().phase).toBe("held");
            expect(camera().pos).toEqual(before.pos);
        });

        it("ends at the last placement asked for", () => {
            const played = playedTo(near);
            planetDirector.show(far);
            planetDirector.skip();
            planetDirector.show(near);
            planetDirector.skip();

            expect(report()).toEqual({ to: near, phase: "arrived", approach: 1, travelling: false });

            // And when the second request re-aims the first in flight, with nothing ended in between.
            load();
            planetDirector.show(landing, { cut: true });
            planetDirector.show(far);
            for (let i = 0; i < 30; i++) planetDirector.frame(1 / 30);
            planetDirector.show(near);
            planetDirector.skip();

            expect(report()).toEqual({ to: near, phase: "arrived", approach: 1, travelling: false });
            expect(planetDirector.frame(0)!.site).toBe("alpha/a2");
            // The same site of the same planet as the played trip ends over, though the planet may be turned otherwise.
            expect(apart(camera().target, camera().pos)).toBeCloseTo(apart(played.target, played.pos), 9);
        });
    });

    it("tells whether two placements are on the same world planet", () => {
        expect(planetDirector.sameWorldBody({ shot: "overview", body: "camp", site: "m1" }, { shot: "overview", body: "home" })).toBe(true);
        expect(planetDirector.sameWorldBody({ shot: "overview", body: "camp", site: "m1" }, { shot: "overview", body: "camp", site: "m2" })).toBe(false);
    });
});
