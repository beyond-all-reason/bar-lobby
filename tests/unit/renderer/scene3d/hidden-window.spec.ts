// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The scene over the planet camera, in a window that is hidden. A hidden window is given no frames, and frames are
// all that play a move; a screen that waits for the scene to arrive must not be left waiting on them. Here the frames
// are given by hand, or not at all, and the clock is a fake one: nothing in this may lean on time passing.

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, watch } from "vue";

vi.mock("@renderer/logic/branding", () => ({ brandingLogic: { backgroundPool: () => ["a.jpg", "b.jpg"], has: () => true, planetsBase: () => undefined } }));

import { LANDING, resetScene, scene, sceneHasCamera, show } from "@renderer/logic/scene";
import { planetDirector } from "@renderer/scene3d/director";
import { sceneData } from "./fixture";

const placements = { home: { body: "alpha", site: "a1" }, camp: { m1: { body: "alpha", site: "a2" }, m2: { body: "beta", site: "b1" } } };
const landing = { shot: LANDING, body: "home" };
const far = { shot: "overview", body: "camp", site: "m2" };
const near = { shot: "overview", body: "camp", site: "m1" };

let hidden = false;

/** Hide the window or bring it back, as the browser tells the page. */
function setHidden(now: boolean): void {
    hidden = now;
    document.dispatchEvent(new Event("visibilitychange"));
}

/** The canvas's part: a frame reaches the camera only while the window is seen. Gives how many it took to arrive. */
function frames(most: number, seconds = 1 / 30): number {
    let given = 0;
    while (!document.hidden && given < most && scene.phase !== "arrived") {
        planetDirector.frame(seconds);
        given++;
    }
    return given;
}

const camera = () => planetDirector.frame(0)!.camera;
const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Every phase the scene reports from here on, in order, as it changes. */
let phases: string[] = [];
let stopListening: (() => void) | undefined;
const arrivals = () => phases.filter((phase) => phase === "arrived").length;

async function start(): Promise<void> {
    resetScene();
    planetDirector.useLoaded({ base: "bar://pack/planets/", data: sceneData(), placements, planets: [] });
    // The scene notices that it now has a camera on the next tick.
    await nextTick();
    show(landing, { cut: true });
}

describe("scene in a hidden window", () => {
    beforeAll(() => Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden }));
    afterAll(() => void Reflect.deleteProperty(document, "hidden"));

    beforeEach(async () => {
        vi.useFakeTimers();
        hidden = false;
        await start();
        phases = [];
        stopListening = watch(
            () => scene.phase,
            (phase) => phases.push(phase),
            { flush: "sync" }
        );
    });

    afterEach(() => {
        stopListening?.();
        vi.useRealTimers();
    });

    it("is the planet camera here, at rest on the landing shot", () => {
        expect(sceneHasCamera()).toBe(true);
        expect(scene.to).toEqual(landing);
        expect(scene.phase).toBe("arrived");
    });

    it("changes nothing while the window is seen: only frames play a move, however long it waits for them", async () => {
        // The director alone, for how many frames the trip takes.
        planetDirector.show(far);
        let alone = 0;
        while (planetDirector.report.value.phase !== "arrived" && alone < 4000) {
            planetDirector.frame(1 / 30);
            alone++;
        }
        await start();
        phases = [];

        show(far);
        expect(scene.phase).toBe("moving");
        expect(scene.approach).toBe(0);

        // No clock stands in for the frames, and being told the window is (still) seen ends nothing.
        expect(vi.getTimerCount()).toBe(0);
        vi.advanceTimersByTime(10 * 60 * 1000);
        setHidden(false);
        expect(scene.phase).toBe("moving");
        expect(scene.approach).toBe(0);

        expect(frames(4000)).toBe(alone);
        expect(phases).toEqual(["moving", "arriving", "arrived"]);
    });

    it("arrives when a move is asked for while hidden, with no frame and no time passing", () => {
        setHidden(true);

        show(far);

        expect(scene.to).toEqual(far);
        expect(scene.phase).toBe("arrived");
        expect(scene.approach).toBe(1);
        expect(planetDirector.busy.value).toBe(false);
        expect(vi.getTimerCount()).toBe(0);
        expect(arrivals()).toBe(1);
    });

    it("arrives when the window is hidden while a move plays", () => {
        show(far);
        expect(frames(30)).toBe(30);
        expect(scene.phase).toBe("moving");

        setHidden(true);

        expect(scene.to).toEqual(far);
        expect(scene.phase).toBe("arrived");
        expect(scene.approach).toBe(1);
        expect(phases).toEqual(["moving", "arrived"]);
    });

    it("is where the move was going when the window is seen again, and plays none of it", async () => {
        // Where the frames leave the camera after the whole trip.
        show(far);
        frames(4000);
        const played = camera();
        await start();
        phases = [];

        show(far);
        frames(30);
        const left = camera();
        setHidden(true);
        expect(frames(4000)).toBe(0);
        vi.advanceTimersByTime(60 * 1000);

        setHidden(false);

        expect(scene.phase).toBe("arrived");
        expect(apart(camera().pos, played.pos)).toBeLessThan(1e-9);
        expect(apart(camera().pos, left.pos)).toBeGreaterThan(1);
        // The first frame back is as long as the canvas lets one be; then they come as usual.
        for (const seconds of [0.1, ...Array<number>(120).fill(1 / 30)]) {
            planetDirector.frame(seconds);
            expect(apart(camera().pos, played.pos)).toBeLessThan(1e-9);
        }
        expect(planetDirector.busy.value).toBe(false);
        expect(phases).toEqual(["moving", "arrived"]);
    });

    it("arrives once only, whatever else the window does afterwards", () => {
        show(far);
        frames(30);
        setHidden(true);
        setHidden(true);
        show(far);
        setHidden(false);
        frames(100);
        planetDirector.frame(0.1);
        setHidden(true);
        setHidden(false);
        show(far);

        expect(arrivals()).toBe(1);
        expect(phases).toEqual(["moving", "arrived"]);
    });

    it("arrives at the last placement asked for while hidden", () => {
        setHidden(true);
        show(far);
        show(near);

        expect(scene.to).toEqual(near);
        expect(scene.phase).toBe("arrived");
        expect(planetDirector.frame(0)!.site).toBe("alpha/a2");

        setHidden(false);
        expect(frames(100)).toBe(0);
        expect(scene.to).toEqual(near);
        expect(scene.phase).toBe("arrived");
    });

    it("arrives at the placement asked for while hidden when another move was playing as the window was hidden", () => {
        show(far);
        frames(30);
        setHidden(true);
        show(near);

        expect(scene.to).toEqual(near);
        expect(scene.phase).toBe("arrived");
        expect(arrivals()).toBe(2);
    });

    it("keeps a held trip held while hidden, until its caller lets it go", () => {
        setHidden(true);
        show(far, { hold: true });

        expect(scene.phase).toBe("held");
        vi.advanceTimersByTime(60 * 1000);
        setHidden(true);
        expect(scene.phase).toBe("held");
        expect(arrivals()).toBe(0);

        show(far);
        expect(scene.to).toEqual(far);
        expect(scene.phase).toBe("arrived");
        expect(arrivals()).toBe(1);
    });

    it("keeps a trip held when the window is hidden before or after it reaches its hold, and seen again", () => {
        show(far, { hold: true });
        frames(10);
        expect(scene.phase).toBe("moving");

        setHidden(true);
        expect(scene.phase).toBe("held");
        const held = camera();
        expect(held.ftl).toBeGreaterThan(0.99);

        setHidden(false);
        planetDirector.frame(0.1);
        setHidden(true);
        expect(scene.phase).toBe("held");
        expect(camera().pos).toEqual(held.pos);

        // Let go while seen, the rest of the trip is played from the hold.
        setHidden(false);
        show(far);
        expect(scene.phase).toBe("moving");
        expect(frames(4000)).toBeGreaterThan(1);
        expect(scene.phase).toBe("arrived");
        expect(arrivals()).toBe(1);
    });

    it("brings the scene home the same way: a landing shot asked for while hidden arrives", () => {
        show(far, { cut: true });
        setHidden(true);

        show({ shot: LANDING, body: "home" });

        expect(scene.to).toEqual(landing);
        expect(scene.phase).toBe("arrived");
    });
});
