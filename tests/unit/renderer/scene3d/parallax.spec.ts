// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The scene's parallax: the camera moved a little towards the pointer at rest. The canvas is mounted with its stage
// stood in for (there is no WebGL here), and the frames and the clock are given by hand.

import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

vi.mock("@renderer/logic/branding", () => ({ brandingLogic: { backgroundPool: () => ["a.jpg"], has: () => true, planetsBase: () => undefined, texture: () => undefined } }));
const drawn = vi.hoisted(() => ({ cameras: [] as { pos: number[]; target: number[] }[] }));
vi.mock("@renderer/scene3d/stage/stage", () => ({
    Stage: class {
        loading = false;
        settled = true;
        setWorld() {}
        setTurns() {}
        setSiteOnShow() {}
        marks = { busy: false, seen: null, wear() {} };
        render(camera: { pos: number[]; target: number[] }) {
            drawn.cameras.push(camera);
        }
        dispose() {}
    },
}));

import { LANDING, resetScene, show } from "@renderer/logic/scene";
import SceneCanvas from "@renderer/scene3d/SceneCanvas.vue";
import { planetDirector } from "@renderer/scene3d/director";
import { PARALLAX_STRENGTH, Parallax } from "@renderer/scene3d/parallax";
import { sceneData } from "./fixture";

const placements = { home: { body: "alpha", site: "a1" }, camp: { m1: { body: "alpha", site: "a2" }, m2: { body: "beta", site: "b1" } } };
const landing = { shot: LANDING, body: "home" };
const far = { shot: "overview", body: "camp", site: "m2" };

let asked: FrameRequestCallback[] = [];
let clock = 0;
let reduced = false;
let canvas: ReturnType<typeof mount> | undefined;

/** Draw frames that are asked for at once, up to a number of them. Gives how many were. */
function refresh(most: number): number {
    let count = 0;
    for (; count < most && asked.length; count++) {
        clock += 1000 / 60;
        asked.shift()!(clock);
    }
    return count;
}

const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const last = () => drawn.cameras[drawn.cameras.length - 1];
/** How far the camera was drawn from where the director has it. */
const shifted = () => apart(last().pos, planetDirector.frame(0)!.camera.pos);
const radius = () => planetDirector.pack.value!.data.world.bodies.find((body) => body.id === planetDirector.body.value)!.radius;

function point(x: number, y: number): void {
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: x * window.innerWidth, clientY: y * window.innerHeight }));
}

async function start(props = {}): Promise<void> {
    canvas = mount(SceneCanvas, { props });
    vi.advanceTimersByTime(1000);
    refresh(1);
    await nextTick();
}

describe("the scene's parallax", () => {
    beforeEach(async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => asked.push(frame));
        vi.stubGlobal("cancelAnimationFrame", () => (asked = []));
        vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
        asked = [];
        drawn.cameras = [];
        clock = 0;
        reduced = false;
        resetScene();
        planetDirector.useLoaded({ base: "bar://pack/planets/", data: sceneData(), placements, planets: [] });
        await nextTick();
        show(landing, { cut: true });
    });

    afterEach(() => {
        canvas?.unmount();
        canvas = undefined;
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it("moves the camera and its aim together, a very little, then goes back to the resting rate", async () => {
        await start();
        const still = planetDirector.frame(0)!.camera;
        point(1, 0.5);

        const frames = refresh(2000);

        // It asked for frames without a pause until it had settled, and then stopped asking.
        expect(frames).toBeGreaterThan(60);
        expect(frames).toBeLessThan(400);
        expect(shifted() / radius() / PARALLAX_STRENGTH).toBeCloseTo(1, 1);
        const moved = last().pos.map((n, i) => n - still.pos[i]);
        const aimed = last().target.map((n, i) => n - still.target[i]);
        expect(apart(moved, aimed)).toBeLessThan(1e-9);
    });

    it("never jumps, not when the pointer crosses the window nor when a move starts", async () => {
        await start();
        point(1, 1);
        refresh(2000);
        point(0, 0);
        refresh(20);
        show(far);
        await nextTick();
        const offsets: number[] = [];
        for (let i = 0; i < 120 && refresh(1); i++) offsets.push(shifted() / radius());

        for (let i = 1; i < offsets.length; i++) expect(Math.abs(offsets[i] - offsets[i - 1])).toBeLessThan(PARALLAX_STRENGTH * 0.1);
        expect(offsets[offsets.length - 1]).toBeLessThan(PARALLAX_STRENGTH * 0.01);
    });

    it("stays still for a player who asked for less motion, and under a blur", async () => {
        reduced = true;
        await start();
        point(1, 1);
        expect(refresh(100)).toBe(0);
        canvas!.unmount();

        reduced = false;
        await start({ blur: true });
        point(1, 1);
        expect(refresh(100)).toBe(0);
        expect(shifted()).toBe(0);
    });
});
