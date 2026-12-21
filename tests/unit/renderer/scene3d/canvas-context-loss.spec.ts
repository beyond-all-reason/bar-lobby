// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The planet scene's canvas when the graphics card drops what it holds for it. The planets' pictures are not kept
// once they are on the card, so the canvas has to be made anew, or the still pictures used where it can't be. The
// stage is stood in for (there is no WebGL here), and the events are the ones the browser sends.

import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

vi.mock("@renderer/logic/branding", () => ({ brandingLogic: { backgroundPool: () => ["a.jpg"], has: () => true, planetsBase: () => undefined, texture: () => undefined } }));
const stage = vi.hoisted(() => ({ render: vi.fn<() => void>(), settled: true }));
vi.mock("@renderer/scene3d/stage/stage", () => ({
    Stage: class {
        loading = false;
        get settled() {
            return stage.settled;
        }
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

import { LANDING, resetScene, scene, sceneCanvas, sceneHasCamera, show } from "@renderer/logic/scene";
import SceneCanvas from "@renderer/scene3d/SceneCanvas.vue";
import { planetDirector } from "@renderer/scene3d/director";
import { sceneData } from "./fixture";

const placements = { home: { body: "alpha", site: "a1" }, camp: { m1: { body: "alpha", site: "a2" } } };

// The display's refreshes, given by hand.
let asked: FrameRequestCallback[] = [];
let clock = 0;
function refresh(times = 1) {
    for (let i = 0; i < times; i++) asked.shift()?.((clock += 1000 / 30));
}

let canvas: ReturnType<typeof mount> | undefined;
const send = (type: "webglcontextlost" | "webglcontextrestored") => canvas!.element.dispatchEvent(new Event(type));
const key = () => sceneCanvas()?.key;

describe("the planet scene's canvas when its graphics context is lost", () => {
    const hidden = vi.spyOn(document, "hidden", "get");
    const quiet = vi.spyOn(console, "warn");

    async function draw() {
        canvas = mount(SceneCanvas);
        vi.advanceTimersByTime(1000);
        refresh();
        await nextTick();
    }

    beforeEach(async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => asked.push(frame));
        vi.stubGlobal("cancelAnimationFrame", () => (asked = []));
        quiet.mockImplementation(() => undefined);
        hidden.mockReturnValue(false);
        stage.render.mockReset();
        stage.settled = true;
        asked = [];
        clock = 0;
        resetScene();
        planetDirector.useLoaded({ base: "bar://pack/planets/", data: sceneData(), placements, planets: [] });
        await nextTick();
        show({ shot: LANDING, body: "home" }, { cut: true });
    });

    afterEach(() => {
        canvas?.unmount();
        canvas = undefined;
        quiet.mockReset();
        hidden.mockReset();
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it("is made anew once the context is back, with the scene where it was", async () => {
        await draw();
        const before = key();
        const at = { ...scene.to };

        send("webglcontextlost");
        vi.advanceTimersByTime(5000);
        expect(key()).toBe(before);
        send("webglcontextrestored");

        expect(key()).not.toBe(before);
        vi.advanceTimersByTime(60000);
        expect(sceneHasCamera()).toBe(true);
        expect(scene.to).toEqual(at);
    });

    it("draws nothing meanwhile, but plays a move to its end", async () => {
        await draw();
        send("webglcontextlost");
        stage.render.mockClear();

        show({ shot: "overview", body: "camp", site: "m1" });
        await nextTick();
        refresh(4000);

        expect(scene.phase).toBe("arrived");
        expect(stage.render).not.toHaveBeenCalled();
    });

    it("gives way to the still pictures when the context doesn't come back", async () => {
        await draw();
        send("webglcontextlost");

        vi.advanceTimersByTime(9000);
        expect(sceneHasCamera()).toBe(true);
        vi.advanceTimersByTime(1500);
        expect(sceneHasCamera()).toBe(false);
    });

    it("waits for as long as the window is hidden", async () => {
        await draw();
        send("webglcontextlost");
        hidden.mockReturnValue(true);
        vi.advanceTimersByTime(60000);
        expect(sceneHasCamera()).toBe(true);

        hidden.mockReturnValue(false);
        vi.advanceTimersByTime(10000);
        expect(sceneHasCamera()).toBe(false);
    });

    it("gives way to the still pictures when the context was lost before anything was drawn, rather than trying over and over", async () => {
        stage.settled = false;
        await draw();
        send("webglcontextlost");
        send("webglcontextrestored");

        expect(sceneHasCamera()).toBe(false);
    });

    it("does nothing more once the canvas is gone", async () => {
        await draw();
        send("webglcontextlost");
        canvas!.unmount();
        canvas = undefined;

        vi.advanceTimersByTime(60000);
        expect(sceneHasCamera()).toBe(true);
    });
});
