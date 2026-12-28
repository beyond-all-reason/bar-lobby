// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// What can be checked of a hero region's own clouds without a GPU: that tiles share the ground between them, that
// they are sent to the graphics card, and that a bad folder costs only them.

import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { heroCloudShares, loadHeroClouds, type HeroClouds } from "@renderer/scene3d/stage/planet/cloudHero";
import { uploadMaps, type PlanetMaps } from "@renderer/scene3d/stage/planet/planet";
import type { PlanetDecoder } from "@renderer/scene3d/stage/planet/decode";
import { regionAxes } from "@renderer/scene3d/stage/planet/region";

/** A run of two tiles, 0.6 across and 0.6 down, that overlap by 0.04 in the middle. */
function twoTiles(): HeroClouds {
    const axes = regionAxes(53, 34);
    const tile = (yMin: number, yMax: number) => ({ texture: new THREE.Texture(), rect: new THREE.Vector4(-0.3, 0.3, yMin, yMax) });
    return { tiles: [tile(-0.02, 0.3), tile(-0.3, 0.02)], ...axes, run: new THREE.Vector4(-0.3, 0.3, -0.3, 0.3), finer: 7, pixelAngle: 0.00015 };
}

afterEach(() => vi.unstubAllGlobals());

describe("hero clouds", () => {
    it("share the ground between tiles, adding up to one, and fade out at the run's edge", () => {
        const hero = twoTiles();
        const at = (x: number, y: number) => heroCloudShares(hero, x, y, 0.036);
        expect(at(0, 0.15)).toEqual([1, 0]);
        expect(at(0, -0.15)).toEqual([0, 1]);
        for (const y of [-0.015, 0, 0.01]) {
            const [north, south] = at(0, y);
            expect(north + south).toBeCloseTo(1, 9);
            expect(north).toBeCloseTo((y + 0.02) / 0.04, 9);
        }
        expect(at(0.299, 0.15)[0]).toBeLessThan(0.01);
        expect(at(0.31, 0.15)).toEqual([0, 0]);
    });

    it("are sent to the graphics card with the planet's other maps: unsent, they read as clear sky", async () => {
        const hero = twoTiles();
        const sent: THREE.Texture[] = [];
        const maps = { heroClouds: hero } as unknown as PlanetMaps;
        await uploadMaps(maps, { whole: (texture) => void sent.push(texture), room: () => undefined, strip: () => undefined }, () => Promise.resolve());
        expect(sent).toEqual(hero.tiles.map((tile) => tile.texture));
    });

    it("are left out, with a warning, when a folder is not a plain one or its description cannot be placed", async () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const decode = vi.fn();
        vi.stubGlobal(
            "fetch",
            vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ centre: { latDeg: 0, lonDeg: 0 }, projection: { type: "mercator" } }) }))
        );
        const decoder = { decode, dispose: () => undefined } as unknown as PlanetDecoder;
        expect(await loadHeroClouds("planets/x/", ["../elsewhere", "clouds-hero/a"], 6144, 4, decoder)).toBeNull();
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(decode).not.toHaveBeenCalled();
        expect(warn).toHaveBeenCalledTimes(2);
        warn.mockRestore();
    });
});
