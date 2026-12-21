// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Where the scene says the site on show is marked, for what the interface draws beside the mark. The mark itself is
// drawn by whatever draws the scene, on the planet; the interface is only told where it is. With still pictures
// there is no place to mark, and nothing to stand by.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";

vi.mock("@renderer/logic/branding", () => ({ brandingLogic: { backgroundPool: () => ["a.jpg", "b.jpg"], has: () => false, planetsBase: () => undefined } }));

import { resetScene, scene, show } from "@renderer/logic/scene";
import { registerSceneDriver, resetSceneDriver } from "@renderer/logic/scene-driver";
import type { SceneDriver, SceneMark, SceneReport } from "@renderer/logic/scene-driver";

const overview = { shot: "overview", body: "planet-a", site: "mission-1" };

/** A driver with a camera, which marks where it is told to, or does not mark at all. */
function fakeDriver(marks = true) {
    const mark = ref<SceneMark | null>(null);
    const usable = ref(true);
    const driver: SceneDriver = {
        usable,
        ready: ref(true),
        report: ref<SceneReport>({ to: null, phase: "arrived", approach: 1, travelling: false }),
        ...(marks ? { mark } : {}),
        show: () => undefined,
        skip: () => undefined,
        sameBody: () => true,
        canvas: { render: () => null },
        canvasKey: ref<string | undefined>("one"),
    };
    return { driver, mark, usable };
}

describe("where the scene says the site on show is marked", () => {
    beforeEach(() => {
        resetSceneDriver();
        resetScene();
    });
    afterEach(() => resetSceneDriver());

    it("is where the driver says its mark is, followed as it moves, and nowhere while the driver has none to be seen", () => {
        const { driver, mark } = fakeDriver();
        registerSceneDriver(driver);
        show(overview);
        expect(scene.mark).toBeNull();

        mark.value = { x: 0.25, y: 0.5, radius: 0.125 };
        expect(scene.mark).toEqual({ x: 0.25, y: 0.5, radius: 0.125 });
        mark.value = { x: 0.5, y: 0.5, radius: 0.125 };
        expect(scene.mark).toEqual({ x: 0.5, y: 0.5, radius: 0.125 });
        mark.value = null;
        expect(scene.mark).toBeNull();
    });

    it("is nowhere once the driver cannot draw the scene, whatever it last said", () => {
        const { driver, mark, usable } = fakeDriver();
        registerSceneDriver(driver);
        mark.value = { x: 0.25, y: 0.5, radius: 0.125 };
        expect(scene.mark).not.toBeNull();

        usable.value = false;
        expect(scene.mark).toBeNull();
    });
});
