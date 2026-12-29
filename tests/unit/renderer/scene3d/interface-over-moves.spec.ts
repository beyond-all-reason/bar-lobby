// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The interface over the planet camera. It does not wait for the camera to arrive: what belongs at a placement is
// drawn as soon as the scene is headed there, and only the faster-than-light of a trip out keeps it back: the way
// back to the landing shot never is. With the interface up while the camera is still moving the player can ask for
// another place before it arrives, so a move re-aimed in flight must carry on from what is on screen. The frames are
// given by hand; nothing here leans on time passing.

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

vi.mock("@renderer/logic/branding", () => ({ brandingLogic: { backgroundPool: () => ["a.jpg", "b.jpg"], has: () => true, planetsBase: () => undefined } }));

import { LANDING, interfaceShown, resetScene, scene, sceneHasCamera, show } from "@renderer/logic/scene";
import type { Placement } from "@renderer/logic/scene";
import { planetDirector } from "@renderer/scene3d/director";
import { FTL_SHOWS, ftlGone, ftlWindow, prepare } from "@renderer/scene3d/rig";
import type { MoveContext } from "@renderer/scene3d/rig";
import { sceneData } from "./fixture";

// Two missions on the far planet, one on the home planet.
const placements = { home: { body: "alpha", site: "a1" }, camp: { m1: { body: "alpha", site: "a2" }, m2: { body: "beta", site: "b1" }, m3: { body: "beta", site: "b2" } } };
const landing = { shot: LANDING, body: "home" };
const far = { shot: "overview", body: "camp", site: "m2" };
const farOther = { shot: "overview", body: "camp", site: "m3" };
const farStart = { shot: "drop", body: "camp", site: "m2" };
const near = { shot: "overview", body: "camp", site: "m1" };

const STYLES = ["curves", "flyto"] as const;
// The effect's level is read at 241 points of a move, so between two of them it can stand a little above the
// thousandth it is counted gone at. This is as much of it as may still be on screen once the interface is let in.
const TRACE = 0.02;

let hidden = false;
function setHidden(now: boolean): void {
    hidden = now;
    document.dispatchEvent(new Event("visibilitychange"));
}

async function start(style: (typeof STYLES)[number] = "curves"): Promise<void> {
    resetScene();
    planetDirector.useLoaded({ base: "bar://pack/planets/", data: sceneData(style), placements, planets: [] });
    // The scene notices that it now has a camera on the next tick.
    await nextTick();
    show(landing, { cut: true });
}

const drawn = () => planetDirector.frame(0)!;
const degreesApart = (a: readonly number[], b: readonly number[]) => (Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI;
const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Give frames until the scene says so, or give up. Gives how many it took. */
function framesUntil(done: () => boolean, most = 8000): number {
    let given = 0;
    while (!done() && given < most) {
        planetDirector.frame(1 / 30);
        given++;
    }
    return given;
}

/** Play the move on show to its end, noting each frame what the interface of `at` and the effect are doing. */
function watchTrip(at: Placement) {
    const seen: { travelling: boolean; shown: boolean; ftl: number; phase: string }[] = [];
    const note = (ftl: number) => seen.push({ travelling: scene.travelling, shown: interfaceShown(at), ftl, phase: scene.phase });
    note(drawn().camera.ftl);
    for (let i = 0; i < 8000 && scene.phase !== "arrived"; i++) note(planetDirector.frame(1 / 30)!.camera.ftl);
    return seen;
}

describe("the interface over the planet camera", () => {
    beforeAll(() => Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden }));
    afterAll(() => void Reflect.deleteProperty(document, "hidden"));

    beforeEach(async () => {
        hidden = false;
        await start();
    });

    describe.each(STYLES)("on a trip to another planet, in the %s style", (style) => {
        beforeEach(() => start(style));

        it("is kept back from the moment the trip sets off, before any faster-than-light shows", () => {
            expect(interfaceShown(landing)).toBe(true);

            show(far);

            expect(scene.travelling).toBe(true);
            expect(interfaceShown(far)).toBe(false);
            // The screen left goes at once.
            expect(interfaceShown(landing)).toBe(false);
            expect(drawn().camera.ftl).toBe(0);
        });

        it("comes in once, as faster-than-light clears, while the camera is still settling in", () => {
            show(far);
            const seen = watchTrip(far);

            const first = seen.findIndex((frame) => frame.shown);
            // Kept back all the way to there, and drawn all the way from there: it comes in once and stays.
            expect(first).toBeGreaterThan(0);
            expect(seen.slice(0, first).every((frame) => frame.travelling && !frame.shown)).toBe(true);
            expect(seen.slice(first).every((frame) => !frame.travelling && frame.shown)).toBe(true);
            // Everything the effect does comes before it: its way up, its full strength and its fade.
            expect(Math.max(...seen.slice(0, first).map((frame) => frame.ftl))).toBeGreaterThan(0.99);
            expect(Math.max(...seen.slice(first).map((frame) => frame.ftl))).toBeLessThan(TRACE);
            // And it does not wait for the camera: there is a good part of the trip still to play behind it.
            expect(seen[first].phase).toBe("arriving");
            expect(seen.length - first).toBeGreaterThan(30);
            expect(seen.at(-1)).toMatchObject({ phase: "arrived", shown: true, travelling: false });
        });

        it("is not kept back on the way home: the landing's is up for the whole trip, over its faster-than-light", async () => {
            show(far, { cut: true });
            show(landing);
            expect(scene.travelling).toBe(true);
            expect(interfaceShown(landing)).toBe(true);
            // The screen left still goes at once.
            expect(interfaceShown(far)).toBe(false);

            const seen = watchTrip(landing);

            expect(seen.every((frame) => frame.shown)).toBe(true);
            // The trip is the same one behind it: the effect comes fully on and the camera settles in after it.
            expect(Math.max(...seen.map((frame) => frame.ftl))).toBeGreaterThan(0.99);
            expect(seen.some((frame) => frame.phase === "arriving")).toBe(true);
            expect(seen.at(-1)).toMatchObject({ phase: "arrived", shown: true, travelling: false });
        });
    });

    describe.each(STYLES)("on a move that has no faster-than-light, in the %s style", (style) => {
        beforeEach(async () => {
            await start(style);
            show(far, { cut: true });
        });

        it.each([
            ["along the necklace to another mission of the planet", farOther],
            ["onto the start shot", farStart],
        ])("is drawn from the moment the camera sets off %s", (_, to) => {
            show(to);

            expect(scene.phase).toBe("moving");
            expect(scene.travelling).toBe(false);
            expect(interfaceShown(to)).toBe(true);
            expect(interfaceShown(far)).toBe(false);

            const seen = watchTrip(to);
            expect(seen.length).toBeGreaterThan(10);
            expect(seen.every((frame) => frame.shown && !frame.travelling && frame.ftl === 0)).toBe(true);
        });
    });

    describe("on a held trip", () => {
        it("is not drawn while the trip waits in faster-than-light, nor after it is let go until that has cleared", () => {
            show(far, { hold: true });
            framesUntil(() => scene.phase === "held");

            expect(scene.phase).toBe("held");
            expect(scene.travelling).toBe(true);
            expect(interfaceShown(far)).toBe(false);
            planetDirector.frame(5);
            expect(interfaceShown(far)).toBe(false);

            show(far);
            expect(scene.phase).toBe("moving");
            expect(interfaceShown(far)).toBe(false);

            framesUntil(() => !scene.travelling);
            expect(scene.phase).toBe("arriving");
            expect(interfaceShown(far)).toBe(true);
        });

        it("is not drawn while a trip that has no faster-than-light waits to set off, and is drawn at once when it is let go", () => {
            show(far, { cut: true });
            show(farStart, { hold: true });

            expect(scene.phase).toBe("held");
            expect(scene.travelling).toBe(false);
            expect(interfaceShown(farStart)).toBe(false);
            expect(interfaceShown(far)).toBe(false);

            show(farStart);
            expect(scene.phase).toBe("moving");
            expect(interfaceShown(farStart)).toBe(true);
        });
    });

    it("is drawn while the planet data is still being read, with no camera yet to wait for", async () => {
        vi.stubGlobal("fetch", () => new Promise(() => undefined));
        planetDirector.forget();
        void planetDirector.use("bar://pack/planets/");
        await nextTick();

        show(far);

        expect(sceneHasCamera()).toBe(true);
        expect(scene.phase).toBe("moving");
        expect(scene.travelling).toBe(false);
        expect(interfaceShown(far)).toBe(true);

        planetDirector.forget();
        vi.unstubAllGlobals();
    });

    describe("in a hidden window", () => {
        it("is drawn at once for a trip asked for while hidden: the move ends there and then", () => {
            setHidden(true);

            show(far);

            expect(scene.phase).toBe("arrived");
            expect(scene.travelling).toBe(false);
            expect(interfaceShown(far)).toBe(true);
        });

        it("is drawn at once when the window is hidden in the middle of faster-than-light", () => {
            show(far);
            framesUntil(() => drawn().camera.ftl > 0.99);
            expect(interfaceShown(far)).toBe(false);

            setHidden(true);

            expect(scene.phase).toBe("arrived");
            expect(interfaceShown(far)).toBe(true);
            expect(drawn().camera.ftl).toBe(0);
        });
    });

    describe("when the player acts before the camera has arrived", () => {
        it("draws the newest place at once and takes the camera there, on a move within one planet", () => {
            show(far, { cut: true });
            show(farOther);
            framesUntil(() => false, 20);
            const before = drawn();

            show(farStart);

            expect(scene.to).toEqual(farStart);
            expect(interfaceShown(farStart)).toBe(true);
            expect(interfaceShown(farOther)).toBe(false);
            // The camera carries on from where it was, and nothing on screen jumps.
            const after = drawn();
            expect(apart(after.camera.pos, before.camera.pos)).toBeLessThan(1e-9);
            expect(degreesApart(after.sun, before.sun)).toBeLessThan(0.01);
            expect(after.turns).toEqual(before.turns);

            framesUntil(() => scene.phase === "arrived");
            expect(scene.phase).toBe("arrived");
            expect(interfaceShown(farStart)).toBe(true);
            expect(drawn().site).toBe("beta/b1");
        });

        it.each(STYLES)("re-aims a trip just out of faster-than-light at another place on the planet it has reached, in the %s style", async (style) => {
            await start(style);
            show(far);
            framesUntil(() => interfaceShown(far));
            expect(scene.phase).toBe("arriving");
            const before = drawn();

            show(farOther);

            // Drawn at once: the new move stays at this planet, and has no faster-than-light of its own.
            expect(scene.travelling).toBe(false);
            expect(interfaceShown(farOther)).toBe(true);
            expect(planetDirector.shownMove.value!.navigation).toBe("site");
            const after = drawn();
            expect(apart(after.camera.pos, before.camera.pos)).toBeLessThan(1e-9);
            expect(degreesApart(after.sun, before.sun)).toBeLessThan(0.01);
            // The planet under the camera is not turned to face it again.
            expect(after.turns).toEqual(before.turns);

            const seen = watchTrip(farOther);
            expect(seen.every((frame) => frame.shown && frame.ftl === 0)).toBe(true);
            expect(scene.to).toEqual(farOther);
            expect(drawn().site).toBe("beta/b2");
        });

        it("counts the camera as at the planet it has reached however early in the trip's time that is", () => {
            // Home from the far planet in this style, the trip is out of faster-than-light before half its time.
            show(far, { cut: true });
            show(landing);
            framesUntil(() => !scene.travelling);
            expect(planetDirector.progress.value).toBeLessThan(0.5);
            const before = drawn();

            show(near);

            expect(planetDirector.shownMove.value!.navigation).toBe("site");
            expect(drawn().turns).toEqual(before.turns);
            expect(scene.travelling).toBe(false);
            expect(interfaceShown(near)).toBe(true);
        });

        it("starts the mission from the overview without waiting for the camera to reach it", () => {
            show(far);
            framesUntil(() => interfaceShown(far));
            expect(scene.phase).not.toBe("arrived");

            show(farStart);

            expect(interfaceShown(farStart)).toBe(true);
            expect(scene.approach).toBe(0);
            let last = 0;
            for (let i = 0; i < 8000 && scene.phase !== "arrived"; i++) {
                planetDirector.frame(1 / 30);
                expect(scene.approach).toBeGreaterThanOrEqual(last - 1e-6);
                expect(interfaceShown(farStart)).toBe(true);
                last = scene.approach;
            }
            expect(scene.approach).toBe(1);
        });

        it("turns a trip back to the landing in the middle of faster-than-light, and draws the landing's at once", () => {
            show(far);
            framesUntil(() => drawn().camera.ftl > 0.99);

            show(landing);

            expect(scene.to).toEqual(landing);
            expect(interfaceShown(far)).toBe(false);
            const seen = watchTrip(landing);
            // Whatever faster-than-light the way back has, the landing's interface is up over it.
            expect(seen.every((frame) => frame.shown)).toBe(true);
            expect(seen.at(-1)).toMatchObject({ phase: "arrived", shown: true });
        });

        it("turns a trip in the middle of faster-than-light to a mission elsewhere, and draws that once it has cleared", () => {
            show(far);
            framesUntil(() => drawn().camera.ftl > 0.99);

            show(near);

            expect(scene.to).toEqual(near);
            expect(interfaceShown(far)).toBe(false);
            const seen = watchTrip(near);
            // A mission is not the landing: whatever faster-than-light the way there has, its interface is never over it.
            expect(seen.filter((frame) => frame.shown).every((frame) => frame.ftl < TRACE)).toBe(true);
            expect(seen.at(-1)).toMatchObject({ phase: "arrived", shown: true });
        });

        it("takes a second request for the same place as nothing new", () => {
            show(far, { cut: true });
            show(farStart);
            framesUntil(() => false, 5);
            const move = planetDirector.shownMove.value;
            const progress = planetDirector.progress.value;

            show(farStart);
            show(farStart);

            expect(planetDirector.shownMove.value).toBe(move);
            expect(planetDirector.progress.value).toBe(progress);
        });
    });
});

describe("when a move's faster-than-light has gone", () => {
    // A move whose effect rises to a peak and falls again, between a fifth and three fifths of the way through.
    const rising = (peak: number) => ({ duration: 10, path: { at: (t: number) => ({ ftl: t > 2 && t < 6 ? peak * Math.sin(((t - 2) / 4) * Math.PI) : 0 }) } }) as unknown as MoveContext;

    it("is where its level last stands above a thousandth", () => {
        const at = ftlGone(rising(1))!;

        expect(at).toBeGreaterThan(0.59);
        expect(at).toBeLessThan(0.6);
    });

    it("is the end of the window of a trip whose effect comes fully on", () => {
        const data = sceneData();
        for (const [from, to] of [
            [
                { shot: "landing", body: "alpha", site: "a1" },
                { shot: "overview", body: "beta", site: "b1" },
            ],
            [
                { shot: "overview", body: "beta", site: "b1" },
                { shot: "landing", body: "alpha", site: "a1" },
            ],
        ]) {
            const trip = prepare(data, from, to);

            expect(ftlWindow(trip)).not.toBeNull();
            expect(ftlGone(trip)).toBe(ftlWindow(trip)!.off);
        }
    });

    it("is told for an effect that shows without ever coming fully on, which has no window", () => {
        const partial = rising(0.5);

        expect(ftlWindow(partial)).toBeNull();
        expect(ftlGone(partial)).toBeGreaterThan(0.59);
    });

    it("is never, for an effect too faint to show and for a move that has none", () => {
        const data = sceneData();

        expect(ftlGone(rising(FTL_SHOWS * 0.9))).toBeNull();
        expect(ftlGone(rising(0))).toBeNull();
        expect(ftlGone(prepare(data, { shot: "overview", body: "beta", site: "b1" }, { shot: "overview", body: "beta", site: "b2" }))).toBeNull();
        expect(ftlGone(prepare(data, { shot: "overview", body: "beta", site: "b1" }, { shot: "drop", body: "beta", site: "b1" }))).toBeNull();
    });
});
