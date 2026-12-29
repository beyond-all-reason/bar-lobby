// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The scene's registration point: with no driver the scene is the still pictures, and with one registered the scene
// goes through it. The drivers here are made up, so nothing in this depends on any real one being in the build.

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import type { Component } from "vue";

// The real branding logic over an install with no pack: three bundled pictures to pick from.
vi.mock("@renderer/store/infos.store", () => ({ infosStore: { branding: undefined } }));
vi.mock("@renderer/logic/theme", () => ({ themeLogic: { setEnabled: () => undefined } }));
vi.mock("@renderer/assets/assetFiles", () => ({ backgroundImages: { a: "a.jpg", b: "b.jpg", c: "c.jpg" }, introVideos: {} }));
vi.mock("@renderer/assets/images/BARLogoFull.png?url", () => ({ default: "logo.png" }));
vi.mock("@renderer/assets/images/logo.svg?url", () => ({ default: "mark.svg" }));

import { currentBackground } from "@renderer/logic/background";
import { LANDING, interfaceShown, onSameBody, resetScene, scene, sceneCanvas, sceneHasCamera, show } from "@renderer/logic/scene";
import type { Placement, ShowOptions } from "@renderer/logic/scene";
import { registerSceneDevTool, registerSceneDriver, resetSceneDriver, sceneDevTools, sceneDriver } from "@renderer/logic/scene-driver";
import type { SceneDriver, SceneReport } from "@renderer/logic/scene-driver";

const landing = { shot: LANDING, body: "home" };
const near = { shot: "overview", body: "camp", site: "m1" };
const far = { shot: "overview", body: "camp", site: "m2" };

let hidden = false;

/** Hide the window or bring it back, as the browser tells the page. */
function setHidden(now: boolean): void {
    hidden = now;
    document.dispatchEvent(new Event("visibilitychange"));
}

/** A driver that does only what it is told: its report is set by hand, and it remembers what it was asked. */
function fakeDriver(key = "one") {
    const usable = ref(true);
    const ready = ref(true);
    const report = ref<SceneReport>({ to: null, phase: "arrived", approach: 1, travelling: false });
    const canvasKey = ref<string | undefined>(key);
    const canvas: Component = { render: () => null };
    const show = vi.fn<(to: Placement, how?: ShowOptions) => void>();
    const skip = vi.fn<() => void>();
    const sameBody = vi.fn<SceneDriver["sameBody"]>(() => true);
    const driver: SceneDriver = { usable, ready, report, show, skip, sameBody, canvas, canvasKey };

    return { driver, usable, ready, report, canvas, canvasKey, show, skip, sameBody };
}

/**
 * Register a driver and let the scene take it up. The scene notices a change of driver on the next tick, as it always
 * has for a change in how it is drawn, and puts the new way where it was last asked to be then.
 */
async function register(driver: SceneDriver): Promise<() => void> {
    const remove = registerSceneDriver(driver);
    await nextTick();
    return remove;
}

describe("scene driver", () => {
    beforeAll(() => Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden }));
    afterAll(() => void Reflect.deleteProperty(document, "hidden"));

    beforeEach(async () => {
        hidden = false;
        resetSceneDriver();
        // The scene notices a change of driver on the next tick; with nothing asked yet, it does nothing about it.
        resetScene();
        await nextTick();
        currentBackground.value = "a.jpg";
    });

    describe("with none registered", () => {
        it("is the still pictures", () => {
            expect(sceneDriver.value).toBeNull();
            expect(sceneHasCamera()).toBe(false);
            expect(sceneCanvas()).toBeNull();
            expect(sceneDevTools).toHaveLength(0);
        });

        it("arrives at once, with nothing to wait for", () => {
            show(landing, { cut: true });
            expect(scene.to).toEqual(landing);
            expect(scene.phase).toBe("arrived");
            expect(scene.approach).toBe(1);
            expect(currentBackground.value).toBe("a.jpg");

            show(far);
            expect(scene.to).toEqual(far);
            expect(scene.phase).toBe("arrived");
            expect(scene.approach).toBe(1);
            expect(["b.jpg", "c.jpg"]).toContain(currentBackground.value);
        });

        it("has no faster-than-light, so the interface of where it was asked to be is drawn at once", () => {
            show(landing, { cut: true });
            expect(scene.travelling).toBe(false);
            expect(interfaceShown(landing)).toBe(true);

            show(far);
            expect(scene.travelling).toBe(false);
            expect(interfaceShown(far)).toBe(true);
            expect(interfaceShown(landing)).toBe(false);
        });

        it("draws nothing over a held trip, and the interface of where it was going once it is let go", () => {
            show(landing, { cut: true });
            show(far, { hold: true });
            expect(interfaceShown(far)).toBe(false);
            expect(interfaceShown(landing)).toBe(false);

            show(far);
            expect(interfaceShown(far)).toBe(true);
        });

        it("cannot tell two placements are on one body", () => {
            expect(onSameBody(near, far)).toBe(false);
        });

        it("is the same whether the window is hidden or seen", () => {
            show(landing, { cut: true });
            setHidden(true);

            show(far);
            expect(scene.to).toEqual(far);
            expect(scene.phase).toBe("arrived");

            show(near, { hold: true });
            expect(scene.phase).toBe("held");
            setHidden(false);
            setHidden(true);
            expect(scene.phase).toBe("held");

            show(near);
            expect(scene.to).toEqual(near);
            expect(scene.phase).toBe("arrived");
        });
    });

    describe("with one registered", () => {
        it("is the driver's camera, and its canvas is what is drawn", () => {
            const fake = fakeDriver();
            registerSceneDriver(fake.driver);

            expect(sceneDriver.value).toBe(fake.driver);
            expect(sceneHasCamera()).toBe(true);
            expect(sceneCanvas()).toEqual({ component: fake.canvas, key: "one" });

            fake.canvasKey.value = "two";
            expect(sceneCanvas()?.key).toBe("two");
        });

        it("keeps the picture up until the driver is ready", () => {
            const fake = fakeDriver();
            fake.ready.value = false;
            registerSceneDriver(fake.driver);

            expect(sceneHasCamera()).toBe(true);
            expect(sceneCanvas()).toBeNull();

            fake.ready.value = true;
            expect(sceneCanvas()?.component).toBe(fake.canvas);
        });

        it("passes every request on, as it was asked, and leaves the pictures alone", async () => {
            const fake = fakeDriver();
            await register(fake.driver);

            show(landing, { cut: true });
            show(far);
            show(far, { hold: true });

            expect(fake.show.mock.calls).toEqual([
                [landing, { cut: true }],
                [far, {}],
                [far, { hold: true }],
            ]);
            expect(fake.skip).not.toHaveBeenCalled();
            expect(currentBackground.value).toBe("a.jpg");
        });

        it("reports what the driver reports, in every phase", async () => {
            const fake = fakeDriver();
            await register(fake.driver);
            show(far);

            for (const [phase, approach, travelling] of [
                ["moving", 0, true],
                ["held", 0.4, true],
                ["arriving", 0.8, false],
                ["arrived", 1, false],
            ] as const) {
                fake.report.value = { to: far, phase, approach, travelling };

                expect(scene.to).toEqual(far);
                expect(scene.phase).toBe(phase);
                expect(scene.approach).toBe(approach);
                expect(scene.travelling).toBe(travelling);
            }
        });

        describe("the interface over its camera", () => {
            let fake: ReturnType<typeof fakeDriver>;
            // The driver's camera, as it would report it, on its way to where it was last asked to be.
            const camera = (phase: SceneReport["phase"], travelling: boolean, to: Placement = far) => (fake.report.value = { to, phase, approach: phase === "arrived" ? 1 : 0.5, travelling });

            beforeEach(async () => {
                fake = fakeDriver();
                await register(fake.driver);
                show(landing, { cut: true });
                camera("arrived", false, landing);
            });

            it("is drawn at once on a move that has no faster-than-light, and stays as the camera arrives", () => {
                expect(interfaceShown(landing)).toBe(true);

                show(far);
                camera("moving", false);
                expect(interfaceShown(far)).toBe(true);
                expect(interfaceShown(landing)).toBe(false);

                camera("arrived", false);
                expect(interfaceShown(far)).toBe(true);
            });

            it("is kept back on a trip from the moment it sets off until its faster-than-light has cleared", () => {
                show(far);
                camera("moving", true);

                expect(interfaceShown(far)).toBe(false);
                // The interface of the place left goes at once: nothing is drawn over faster-than-light.
                expect(interfaceShown(landing)).toBe(false);
            });

            it("comes in as faster-than-light clears, before the camera has arrived", () => {
                show(far);
                camera("moving", true);
                camera("arriving", false);

                expect(scene.phase).not.toBe("arrived");
                expect(interfaceShown(far)).toBe(true);

                camera("arrived", false);
                expect(interfaceShown(far)).toBe(true);
            });

            it("is never kept back on the way back to the landing shot, whatever faster-than-light the trip has", () => {
                show(far, { cut: true });
                camera("arrived", false);

                show(landing);
                camera("moving", true, landing);

                expect(scene.travelling).toBe(true);
                expect(interfaceShown(landing)).toBe(true);
                // Only the landing's: the interface of the place left still goes at once.
                expect(interfaceShown(far)).toBe(false);

                camera("arriving", false, landing);
                expect(interfaceShown(landing)).toBe(true);
                camera("arrived", false, landing);
                expect(interfaceShown(landing)).toBe(true);
            });

            it("is not drawn over a held trip, in faster-than-light or before setting off, until the trip is let go", () => {
                show(far, { hold: true });
                camera("held", true);
                expect(interfaceShown(far)).toBe(false);

                camera("held", false);
                expect(interfaceShown(far)).toBe(false);

                show(far);
                camera("moving", false);
                expect(interfaceShown(far)).toBe(true);
            });

            it("is that of the newest place when the player acts before the camera has arrived", () => {
                show(far);
                camera("moving", false);
                expect(interfaceShown(far)).toBe(true);

                show(near);
                camera("moving", false, near);

                expect(fake.show).toHaveBeenLastCalledWith(near, {});
                expect(interfaceShown(near)).toBe(true);
                expect(interfaceShown(far)).toBe(false);
            });

            it("is drawn at once when the driver is lost in the middle of faster-than-light", async () => {
                show(far);
                camera("moving", true);
                expect(interfaceShown(far)).toBe(false);

                fake.usable.value = false;
                await nextTick();

                expect(scene.travelling).toBe(false);
                expect(interfaceShown(far)).toBe(true);
            });

            it("is drawn at once when the window is hidden and the driver ends its move there", () => {
                // A driver that ends the move on show when asked to, as one must.
                fake.skip.mockImplementation(() => void camera("arrived", false, fake.report.value.to ?? far));
                fake.show.mockImplementation((to) => void camera("moving", true, to));
                show(far);
                expect(interfaceShown(far)).toBe(false);

                setHidden(true);
                expect(interfaceShown(far)).toBe(true);

                show(near);
                expect(interfaceShown(near)).toBe(true);
            });
        });

        it("asks the driver whether two placements are on one body", () => {
            const fake = fakeDriver();
            registerSceneDriver(fake.driver);

            expect(onSameBody(near, far)).toBe(true);
            expect(fake.sameBody).toHaveBeenCalledWith(near, far);

            fake.sameBody.mockReturnValue(false);
            expect(onSameBody(near, far)).toBe(false);
        });

        it("has the driver skip a move asked for while the window is hidden", async () => {
            const fake = fakeDriver();
            await register(fake.driver);
            setHidden(true);
            fake.skip.mockClear();
            const order: string[] = [];
            fake.show.mockImplementation(() => void order.push("show"));
            fake.skip.mockImplementation(() => void order.push("skip"));

            show(far);

            expect(order).toEqual(["show", "skip"]);
        });

        it("has the driver skip the move on show when the window is hidden, and not when it is seen again", async () => {
            const fake = fakeDriver();
            await register(fake.driver);
            show(far);
            expect(fake.skip).not.toHaveBeenCalled();

            setHidden(true);
            expect(fake.skip).toHaveBeenCalledTimes(1);

            setHidden(false);
            expect(fake.skip).toHaveBeenCalledTimes(1);
        });

        it("is put where the scene was last asked to be, when it comes after the request", async () => {
            show(landing, { cut: true });
            show(far);
            const picture = currentBackground.value;
            const fake = fakeDriver();

            registerSceneDriver(fake.driver);
            await nextTick();

            expect(fake.show.mock.calls).toEqual([[far, { cut: true }]]);
            expect(currentBackground.value).toBe(picture);
        });

        it("gives the scene back to the pictures when it is taken away", async () => {
            const fake = fakeDriver();
            const remove = await register(fake.driver);
            show(far);
            fake.report.value = { to: far, phase: "moving", approach: 0.2, travelling: false };
            expect(scene.phase).toBe("moving");

            remove();
            await nextTick();

            expect(sceneDriver.value).toBeNull();
            expect(sceneHasCamera()).toBe(false);
            expect(scene.to).toEqual(far);
            expect(scene.phase).toBe("arrived");
            expect(scene.approach).toBe(1);
        });
    });

    describe("registered twice", () => {
        it("goes through the second only, put where the scene was last asked to be", async () => {
            const first = fakeDriver("first");
            const second = fakeDriver("second");
            await register(first.driver);
            show(far);
            first.show.mockClear();

            registerSceneDriver(second.driver);
            await nextTick();

            expect(sceneDriver.value).toBe(second.driver);
            expect(sceneCanvas()).toEqual({ component: second.canvas, key: "second" });
            expect(second.show.mock.calls).toEqual([[far, { cut: true }]]);

            show(near);
            setHidden(true);
            second.report.value = { to: near, phase: "arriving", approach: 0.9, travelling: false };

            expect(second.show).toHaveBeenLastCalledWith(near, {});
            expect(second.skip).toHaveBeenCalledTimes(1);
            expect(scene.phase).toBe("arriving");
            expect(first.show).not.toHaveBeenCalled();
            expect(first.skip).not.toHaveBeenCalled();
        });

        it("keeps the second when the first is taken away, and has none once the second is", () => {
            const first = fakeDriver("first");
            const second = fakeDriver("second");
            const removeFirst = registerSceneDriver(first.driver);
            const removeSecond = registerSceneDriver(second.driver);

            removeFirst();
            expect(sceneDriver.value).toBe(second.driver);

            removeSecond();
            expect(sceneDriver.value).toBeNull();
            expect(sceneHasCamera()).toBe(false);
        });

        it("takes the same driver again without a second trip", async () => {
            const fake = fakeDriver();
            await register(fake.driver);
            show(far);
            fake.show.mockClear();

            registerSceneDriver(fake.driver);
            await nextTick();

            expect(sceneDriver.value).toBe(fake.driver);
            expect(fake.show).not.toHaveBeenCalled();
        });
    });

    describe("when the driver says it has failed", () => {
        it("goes back to the still pictures, at the placement last asked for, and arrives", async () => {
            const fake = fakeDriver();
            await register(fake.driver);
            show(landing, { cut: true });
            show(far);
            fake.report.value = { to: far, phase: "moving", approach: 0.3, travelling: false };
            expect(scene.phase).toBe("moving");

            fake.usable.value = false;
            await nextTick();

            expect(sceneHasCamera()).toBe(false);
            expect(sceneCanvas()).toBeNull();
            expect(scene.to).toEqual(far);
            expect(scene.phase).toBe("arrived");
            expect(scene.approach).toBe(1);
            expect(["b.jpg", "c.jpg"]).toContain(currentBackground.value);
            expect(onSameBody(near, far)).toBe(false);
        });

        it("asks nothing more of it, and still arrives", async () => {
            const fake = fakeDriver();
            await register(fake.driver);
            show(far);
            fake.usable.value = false;
            await nextTick();
            fake.show.mockClear();

            show(near);
            show(landing);

            expect(fake.show).not.toHaveBeenCalled();
            expect(scene.to).toEqual(landing);
            expect(scene.phase).toBe("arrived");
        });

        it("goes through it again, at the placement last asked for, if it becomes usable again", async () => {
            const fake = fakeDriver();
            await register(fake.driver);
            fake.usable.value = false;
            await nextTick();
            show(near);
            fake.show.mockClear();

            fake.usable.value = true;
            await nextTick();

            expect(sceneHasCamera()).toBe(true);
            expect(fake.show.mock.calls).toEqual([[near, { cut: true }]]);
        });
    });

    describe("development tools", () => {
        const panel: Component = { render: () => null };

        it("are listed in the order they were registered", () => {
            registerSceneDevTool({ id: "one", label: "One", panel });
            registerSceneDevTool({ id: "two", label: "Two", panel });

            expect(sceneDevTools.map((tool) => tool.label)).toEqual(["One", "Two"]);
        });

        it("take the place of one with the same id", () => {
            registerSceneDevTool({ id: "one", label: "One", panel });
            registerSceneDevTool({ id: "two", label: "Two", panel });
            registerSceneDevTool({ id: "one", label: "One again", panel });

            expect(sceneDevTools.map((tool) => tool.label)).toEqual(["One again", "Two"]);
        });
    });
});
