// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The planet scene's canvas when a frame cannot be drawn. Frames are all that play a move, and the interface is kept
// back over a trip's faster-than-light; so a frame that fails must not leave the camera stopped there with the
// interface kept back for good. The scene goes back to the still pictures, where every trip has arrived. The stage
// is stood in for (there is no WebGL here), and the frames and the clock are given by hand.

import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

vi.mock("@renderer/logic/branding", () => ({ brandingLogic: { backgroundPool: () => ["a.jpg", "b.jpg"], has: () => true, planetsBase: () => undefined, texture: () => undefined } }));
const stage = vi.hoisted(() => ({ render: vi.fn<() => void>() }));
vi.mock("@renderer/scene3d/stage/stage", () => ({
    Stage: class {
        loading = false;
        settled = true;
        setWorld() {}
        setTurns() {}
        setSiteOnShow() {}
        marks = { busy: false, seen: null, wear() {} };
        render() {
            stage.render();
        }
        dispose() {}
    },
}));

import { LANDING, interfaceShown, resetScene, scene, sceneHasCamera, show } from "@renderer/logic/scene";
import SceneCanvas from "@renderer/scene3d/SceneCanvas.vue";
import { planetDirector } from "@renderer/scene3d/director";
import { sceneData } from "./fixture";

const placements = { home: { body: "alpha", site: "a1" }, camp: { m1: { body: "alpha", site: "a2" }, m2: { body: "beta", site: "b1" } } };
const landing = { shot: LANDING, body: "home" };
const far = { shot: "overview", body: "camp", site: "m2" };

// The display's refreshes, given by hand: each takes the frame the canvas asked for, if it asked for one.
let asked: FrameRequestCallback[] = [];
let clock = 0;
function refresh(times = 1): number {
    let drawn = 0;
    for (let i = 0; i < times; i++) {
        const frame = asked.shift();
        if (!frame) break;
        clock += 1000 / 30;
        frame(clock);
        drawn++;
    }
    return drawn;
}

let canvas: ReturnType<typeof mount> | undefined;

describe("the planet scene's canvas when a frame cannot be drawn", () => {
    const quiet = vi.spyOn(console, "warn");

    beforeEach(async () => {
        // Only the pause between frames at rest is on the fake clock: the frames themselves are given by refresh().
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => asked.push(frame));
        vi.stubGlobal("cancelAnimationFrame", () => (asked = []));
        quiet.mockImplementation(() => undefined);
        stage.render.mockReset();
        asked = [];
        clock = 0;
        resetScene();
        planetDirector.useLoaded({ base: "bar://pack/planets/", data: sceneData(), placements, planets: [] });
        await nextTick();
        show(landing, { cut: true });
        canvas = mount(SceneCanvas);
        // At rest the canvas asks for a frame after a pause.
        vi.advanceTimersByTime(1000);
        refresh();
    });

    afterEach(() => {
        canvas?.unmount();
        canvas = undefined;
        quiet.mockReset();
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it("plays a trip by its frames while they can be drawn", async () => {
        show(far);
        await nextTick();

        expect(refresh(4000)).toBeGreaterThan(30);

        expect(sceneHasCamera()).toBe(true);
        expect(scene.phase).toBe("arrived");
        expect(interfaceShown(far)).toBe(true);
    });

    it("goes back to the still pictures, and draws the interface, when a frame fails in the middle of faster-than-light", async () => {
        show(far);
        await nextTick();
        // Into faster-than-light, where the interface is kept back.
        for (let i = 0; i < 4000 && (planetDirector.frame(0)?.camera.ftl ?? 0) < 0.99; i++) refresh();
        expect(scene.travelling).toBe(true);
        expect(interfaceShown(far)).toBe(false);

        stage.render.mockImplementation(() => {
            throw new Error("the frame could not be drawn");
        });
        refresh();
        await nextTick();

        expect(planetDirector.usable.value).toBe(false);
        expect(sceneHasCamera()).toBe(false);
        expect(scene.to).toEqual(far);
        expect(scene.phase).toBe("arrived");
        expect(scene.travelling).toBe(false);
        expect(interfaceShown(far)).toBe(true);
        // And it asks for no more frames of a scene it cannot draw.
        expect(asked).toHaveLength(0);
        expect(quiet).toHaveBeenCalled();
    });
});
