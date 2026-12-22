// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// A move re-aimed while the camera is in flight: the player asked for another place before the camera had reached
// the last one. The new move carries on from what is on screen, so nothing jumps: not the camera, not the light, and
// not the planet under the camera. A camera re-aimed at speed sheds that speed over a moment instead of stopping
// dead, and the faster-than-light it was in winds down instead of being cut.

import { beforeEach, describe, expect, it } from "vitest";
import { planetDirector } from "@renderer/scene3d/director";
import { sceneData } from "./fixture";

// Two missions on the far planet, one on the home planet.
const placements = { home: { body: "alpha", site: "a1" }, camp: { m1: { body: "alpha", site: "a2" }, m2: { body: "beta", site: "b1" }, m3: { body: "beta", site: "b2" } } };
const landing = { shot: "landing", body: "home" };
const far = { shot: "overview", body: "camp", site: "m2" };
const farOther = { shot: "overview", body: "camp", site: "m3" };
const near = { shot: "overview", body: "camp", site: "m1" };

const report = () => planetDirector.report.value;
const drawn = () => planetDirector.frame(0)!;
const degreesApart = (a: readonly number[], b: readonly number[]) => (Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI;
const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function load(style = "curves") {
    planetDirector.useLoaded({ base: "bar://pack/planets/", data: sceneData(style), placements, planets: [] });
}

/** Give frames until the trip on show is out of faster-than-light, with the camera still to settle in. */
function outOfFasterThanLight(): void {
    for (let i = 0; i < 8000 && report().phase !== "arriving"; i++) planetDirector.frame(1 / 30);
    expect(report().phase).toBe("arriving");
}

describe("a move re-aimed in flight", () => {
    beforeEach(() => load());

    it("carries on from where the camera is, and swings the sun on from where it stood", () => {
        planetDirector.show(far, { cut: true });
        planetDirector.show(farOther);
        for (let i = 0; i < 20; i++) planetDirector.frame(1 / 30);
        const before = drawn();
        // The light is part of the way round by now: neither the sun of the place left nor of the place gone to.
        planetDirector.show(far, { cut: true });
        const left = drawn().sun;
        planetDirector.show(farOther, { cut: true });
        const reached = drawn().sun;
        expect(degreesApart(before.sun, left)).toBeGreaterThan(1);
        expect(degreesApart(before.sun, reached)).toBeGreaterThan(1);

        // The same again, and this time back the way it came before it gets there.
        planetDirector.show(far, { cut: true });
        planetDirector.show(farOther);
        for (let i = 0; i < 20; i++) planetDirector.frame(1 / 30);
        planetDirector.show(far);
        const after = drawn();

        expect(apart(after.camera.pos, before.camera.pos)).toBeLessThan(1e-9);
        expect(degreesApart(after.sun, before.sun)).toBeLessThan(0.01);

        // From there it swings, without a jump, to the sun of the place now asked for.
        let last = after.sun;
        for (let i = 0; i < 8000 && report().phase !== "arrived"; i++) {
            const sun = planetDirector.frame(1 / 30)!.sun;
            expect(degreesApart(sun, last)).toBeLessThan(3);
            last = sun;
        }
        expect(degreesApart(last, left)).toBeLessThan(0.01);
    });

    it.each(["curves", "flyto"])("stays at the planet a trip has reached, and does not turn it under the camera, in the %s style", (style) => {
        load(style);
        planetDirector.show(landing, { cut: true });
        planetDirector.show(far);
        outOfFasterThanLight();
        const before = drawn();

        planetDirector.show(farOther);

        const after = drawn();
        expect(planetDirector.shownMove.value!.navigation).toBe("site");
        expect(after.turns).toEqual(before.turns);
        expect(apart(after.camera.pos, before.camera.pos)).toBeLessThan(1e-9);
        expect(degreesApart(after.sun, before.sun)).toBeLessThan(0.01);
        // A move round one planet has no faster-than-light: it does not go back into it. Running on as it sheds its
        // speed, the camera keeps off the ground.
        let ftl = 0;
        let lowest = Infinity;
        for (let i = 0; i < 8000 && report().phase !== "arrived"; i++) {
            const camera = planetDirector.frame(1 / 30)!.camera;
            ftl = Math.max(ftl, camera.ftl);
            lowest = Math.min(lowest, apart(camera.pos, [5000, 0, 0]));
        }
        expect(ftl).toBe(0);
        expect(lowest).toBeGreaterThan(1.5);
        expect(report().to).toEqual(farOther);
        expect(drawn().site).toBe("beta/b2");
    });

    it.each(["curves", "flyto"])("turns back at the height of faster-than-light without a jump, in the %s style", (style) => {
        load(style);
        planetDirector.show(landing, { cut: true });
        planetDirector.show(far);
        let camera = drawn().camera;
        for (let i = 0; i < 8000 && camera.ftl < 0.99; i++) camera = planetDirector.frame(1 / 30)!.camera;
        const speed = camera.speed;

        // Back to the place it has just left: the player leaving the campaign mid-trip.
        planetDirector.show(landing);

        const frames = [camera];
        for (let i = 0; i < 8000 && report().phase !== "arrived"; i++) frames.push(planetDirector.frame(1 / 30)!.camera);
        // The last frame is the camera at rest, drawn on a clock of its own.
        const moving = frames.slice(0, -1);
        const view = (c: typeof camera) => {
            const look = [c.target[0] - c.pos[0], c.target[1] - c.pos[1], c.target[2] - c.pos[2]];
            return look.map((x) => x / Math.hypot(...look));
        };
        for (let i = 1; i < moving.length; i++) {
            const [a, b] = [moving[i - 1], moving[i]];
            // Its speed changes by a little each frame (the lens kick goes with it), and so do where it looks, its
            // lens and the effect. The effects' clock runs straight on.
            expect(apart(b.vel, a.vel)).toBeLessThan(0.25 * speed);
            expect(degreesApart(view(b), view(a))).toBeLessThan(6);
            expect(Math.abs(b.fov - a.fov)).toBeLessThan(1);
            expect(Math.abs(b.ftl - a.ftl)).toBeLessThan(0.15);
            expect(b.t - a.t).toBeCloseTo(1 / 30, 9);
        }
        // The effect winds down from where it stood, before anything the trip back does with it.
        for (let i = 1; i <= 5; i++) expect(moving[i].ftl).toBeLessThan(moving[i - 1].ftl);
        expect(report().to).toEqual(landing);
    });

    it("turns to the place now asked for while it gathers speed, and is there sooner than a whole trip", () => {
        load("flyto");
        planetDirector.show(far, { cut: true });
        planetDirector.show(landing);
        const whole = planetDirector.shownMove.value!.duration;
        let camera = drawn().camera;
        for (let i = 0; i < 8000 && camera.ftl < 0.99; i++) camera = planetDirector.frame(1 / 30)!.camera;

        planetDirector.show(far);

        expect(planetDirector.shownMove.value!.duration).toBeLessThan(0.8 * whole);
        for (let t = 0; t < 4; t += 1 / 30) camera = planetDirector.frame(1 / 30)!.camera;
        const look = [camera.target[0] - camera.pos[0], camera.target[1] - camera.pos[1], camera.target[2] - camera.pos[2]];
        const way = [5000 - camera.pos[0], -camera.pos[1], -camera.pos[2]];
        const unit = (v: number[]) => v.map((x) => x / Math.hypot(...v));
        expect(degreesApart(unit(look), unit(way))).toBeLessThan(30);
    });

    it("counts the camera as at the planet it has reached by where it is, not by how much of the trip's time has run", () => {
        // Home from the far planet in this style, the trip is out of faster-than-light before half its time.
        planetDirector.show(far, { cut: true });
        planetDirector.show(landing);
        outOfFasterThanLight();
        expect(planetDirector.progress.value).toBeLessThan(0.5);
        const before = drawn();

        planetDirector.show(near);

        expect(planetDirector.shownMove.value!.navigation).toBe("site");
        expect(drawn().turns).toEqual(before.turns);
    });

    it("is still a trip to the far planet when the camera has only just set off for somewhere else on it", () => {
        planetDirector.show(landing, { cut: true });
        planetDirector.show(far);
        for (let i = 0; i < 10; i++) planetDirector.frame(1 / 30);

        planetDirector.show(farOther);

        expect(planetDirector.shownMove.value!.navigation).toBe("travel");
        for (let i = 0; i < 8000 && report().phase !== "arrived"; i++) planetDirector.frame(1 / 30);
        expect(report().to).toEqual(farOther);
    });

    it("keeps the sun where it stood when the move in flight is planned again in tuned styles", () => {
        planetDirector.show(far, { cut: true });
        planetDirector.show(farOther);
        for (let i = 0; i < 20; i++) planetDirector.frame(1 / 30);
        const before = drawn().sun;

        planetDirector.restyle();

        expect(degreesApart(drawn().sun, before)).toBeLessThan(0.01);
    });
});
