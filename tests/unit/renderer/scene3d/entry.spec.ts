// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The planet scene making itself known: the client names no file of it, and finds its entry by pattern. Here the
// folder is in the build, so loading the registration point alone must leave the planet scene registered.

import { describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

vi.mock("@renderer/logic/branding", () => ({ brandingLogic: { backgroundPool: () => ["a.jpg", "b.jpg"], has: () => true, planetsBase: () => undefined } }));

import { registerSceneDevTool, registerSceneDriver, resetSceneDriver, sceneDevTools, sceneDriver } from "@renderer/logic/scene-driver";
import { planetDirector } from "@renderer/scene3d/director";
import install from "@renderer/scene3d/entry";
import { SKY_DEFAULTS, skyTuning } from "@renderer/scene3d/sky";
import { sceneData } from "./fixture";

const placements = { home: { body: "alpha", site: "a1" }, camp: { m1: { body: "alpha", site: "a2" }, m2: { body: "beta", site: "b1" } } };

describe("the planet scene's entry", () => {
    it("is found by the registration point without being named, and registers the planet camera and its tools", () => {
        const driver = sceneDriver.value;

        expect(driver).not.toBeNull();
        expect(driver!.report).toBe(planetDirector.report);
        // And where it marks the site on show, for what the interface draws beside the mark.
        expect(driver!.mark).toBe(planetDirector.mark);
        expect(sceneDevTools.map((tool) => [tool.id, tool.label])).toEqual([
            ["camera", "Scene Camera"],
            ["sky", "Sky"],
        ]);
    });

    it("says it is usable only while the pack has planets and their data has not failed", () => {
        const driver = sceneDriver.value!;
        planetDirector.forget();
        expect(driver.usable.value).toBe(false);
        expect(driver.ready.value).toBe(false);

        planetDirector.useLoaded({ base: "bar://pack/planets/", data: sceneData(), placements, planets: [] });
        expect(driver.usable.value).toBe(true);
        expect(driver.ready.value).toBe(true);
        expect(driver.canvasKey.value).toContain("bar://pack/planets/");

        planetDirector.fail("no WebGL here");
        expect(driver.usable.value).toBe(false);
        expect(driver.ready.value).toBe(false);
    });

    it("passes the camera's own answers on", () => {
        const driver = sceneDriver.value!;
        planetDirector.useLoaded({ base: "bar://pack/planets/", data: sceneData(), placements, planets: [] });

        driver.show({ shot: "overview", body: "camp", site: "m2" });
        expect(driver.report.value.phase).toBe("moving");
        driver.skip();
        expect(driver.report.value).toEqual({ to: { shot: "overview", body: "camp", site: "m2" }, phase: "arrived", approach: 1, travelling: false });

        expect(driver.sameBody({ shot: "overview", body: "camp", site: "m1" }, { shot: "landing", body: "home" })).toBe(true);
        expect(driver.sameBody({ shot: "overview", body: "camp", site: "m1" }, { shot: "overview", body: "camp", site: "m2" })).toBe(false);
    });

    it("registers the same again when asked to", () => {
        resetSceneDriver();
        expect(sceneDriver.value).toBeNull();

        install({ registerDriver: registerSceneDriver, registerDevTool: registerSceneDevTool });

        expect(sceneDriver.value?.report).toBe(planetDirector.report);
        expect(sceneDevTools).toHaveLength(2);
    });

    it("gives the sky the pack's own numbers, and the code's when the pack has none", () => {
        const sky = { ...SKY_DEFAULTS, bright: 450 };
        planetDirector.useLoaded({ base: "bar://pack/planets/", data: sceneData(), placements, planets: [], sky });
        return nextTick().then(async () => {
            expect(skyTuning.fromPack).toEqual(sky);
            planetDirector.useLoaded({ base: "bar://pack/planets/", data: sceneData(), placements, planets: [] });
            await nextTick();
            expect(skyTuning.fromPack).toEqual(SKY_DEFAULTS);
        });
    });
});
