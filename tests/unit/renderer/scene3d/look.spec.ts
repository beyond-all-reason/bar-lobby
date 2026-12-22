// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// A planet's own look as its planet.json gives it, and the sums that put its cloud layer over its highest ground.
// Whether the planet then looks right can only be seen on screen.

import { describe, expect, it } from "vitest";
import { AIR_LOOK, colourText } from "@renderer/scene3d/stage/planet/atmosphere";
import { CLOUD_CLEAR, LOOK_LIMITS, TERRAIN_HEIGHT, loweredRadius, planetHeights, planetLook } from "@renderer/scene3d/stage/planet/look";
import type { PlanetShape } from "@renderer/scene3d/stage/planet/look";
import type { PlanetData } from "@renderer/scene3d/stage/planet/planet";

/** A made-up planet: ground from 5.2 to 5.6 at the renderer's own height, and a cloud sheet its artist put low among the hills. */
const shape: PlanetShape = { radius: 5, bias: 0.2, fullRelief: 0.4, cloudsSize: 5.25 };

describe("a planet's look from its file", () => {
    it("is what every planet had before when the file says nothing", () => {
        const look = planetLook({});
        expect(look).toEqual({ terrainHeight: TERRAIN_HEIGHT, regionHeightScale: 1, air: { ...AIR_LOOK } });
        expect(planetLook(null)).toEqual(look);
        expect(planetLook(undefined)).toEqual(look);
    });

    it("takes the file's own figures, each kept within its limits", () => {
        const air = { colour: "#f0a860", amount: 12, haze: 0.5, depth: 0.03, glow: 3, sunset: 1.5 };
        const look = planetLook({ terrainHeight: 0.1, regionHeightScale: 0.15, air });
        expect(look).toEqual({ terrainHeight: 0.1, regionHeightScale: 0.15, air: { ...AIR_LOOK, ...air } });

        const wild = planetLook({ terrainHeight: 9, regionHeightScale: -2, air: { colour: "sky blue", amount: 1000, haze: -1, depth: 0, glow: 1e9, sunset: -3 } });
        expect(wild.terrainHeight).toBe(LOOK_LIMITS.terrainHeight[1]);
        expect(wild.regionHeightScale).toBe(LOOK_LIMITS.regionHeightScale[0]);
        expect(wild.air).toEqual({
            ...AIR_LOOK,
            colour: AIR_LOOK.colour,
            amount: LOOK_LIMITS.air.amount[1],
            haze: LOOK_LIMITS.air.haze[0],
            depth: LOOK_LIMITS.air.depth[0],
            glow: LOOK_LIMITS.air.glow[1],
            sunset: LOOK_LIMITS.air.sunset[0],
        });

        // What is not a number is as good as left out.
        const broken = planetLook({ terrainHeight: "tall", regionHeightScale: NaN, air: { depth: null, colour: 12.5 } } as unknown as PlanetData);
        expect(broken).toEqual(planetLook({}));
    });
});

describe("what a planet's air has only if its file asks: an absorber and an airglow", () => {
    it("takes each from the file, whole or in part, kept within its limits", () => {
        const air = planetLook({ air: { absorb: { colour: "#40C0FF", amount: 0.5 }, airglow: { colour: "#ff40c0", strength: 4, height: 0.05, thickness: 0.002, day: 0 } } }).air;
        expect(air.absorb).toEqual({ colour: "#40c0ff", amount: 0.5 });
        expect(air.airglow).toEqual({ colour: "#ff40c0", strength: 4, height: 0.05, thickness: 0.002, day: 0 });

        const wild = planetLook({ air: { absorb: { colour: 7.5, amount: 99 }, airglow: { strength: -1, height: 9, thickness: 0, day: 3 } } } as unknown as PlanetData).air;
        expect(wild.absorb).toEqual({ colour: AIR_LOOK.absorb.colour, amount: LOOK_LIMITS.air.absorb.amount[1] });
        expect(wild.airglow).toEqual({
            colour: AIR_LOOK.airglow.colour,
            strength: LOOK_LIMITS.air.airglow.strength[0],
            height: LOOK_LIMITS.air.airglow.height[1],
            thickness: LOOK_LIMITS.air.airglow.thickness[0],
            day: LOOK_LIMITS.air.airglow.day[1],
        });
        expect(planetLook({ air: { absorb: "lots", airglow: 3 } } as unknown as PlanetData)).toEqual(planetLook({}));
    });
});

describe("the colour of a planet's sky", () => {
    it("is read as #rrggbb, or as the number the renderer's settings keep colours as", () => {
        expect(colourText("#84CEEA")).toBe("#84ceea");
        expect(colourText(0x84ceea)).toBe("#84ceea");
        expect(colourText(0x00ff00)).toBe("#00ff00");
        for (const not of ["blue", "#12345", "#gggggg", -1, 0x1000000, 1.5, null, undefined, {}]) expect(colourText(not, "#010203")).toBe("#010203");
    });
});

describe("where a planet's ground and its cloud layer stand", () => {
    const usual = planetLook({});

    it("stands the cloud layer clear of the highest ground where its artist's height would be among the hills", () => {
        const heights = planetHeights(shape, usual);
        // Where the artist had the sheet, lowered with the ground: an eighth of the way up the hills.
        expect(loweredRadius(shape.cloudsSize, shape, TERRAIN_HEIGHT)).toBeCloseTo(5.2125, 9);
        expect(heights.groundTop).toBeCloseTo(5.3, 9);
        expect(heights.cloudBase).toBeCloseTo(5.3 * (1 + CLOUD_CLEAR), 9);
        expect(heights.cloudBase).toBeGreaterThan(heights.groundTop);
    });

    it("leaves a cloud sheet that is under all the ground where it is, unseen as its artist left it", () => {
        // Under the lowest ground, inside the planet: lifted clear, it would put clouds on a planet that shows none.
        const buried = planetHeights({ ...shape, cloudsSize: 5.1 }, usual, { height: 0.9, rise: 0.8 });
        expect(buried.cloudsBuried).toBe(true);
        expect(buried.cloudBase).toBe(5.1);
        expect(buried.cloudBase).toBeLessThan(buried.bottom);
        // On the lowest ground or anywhere above it, it is a layer that shows, and is kept clear of the ground.
        const onTheGround = planetHeights({ ...shape, cloudsSize: 5.2 }, usual);
        expect(onTheGround.cloudsBuried).toBe(false);
        expect(onTheGround.cloudBase).toBeGreaterThan(onTheGround.groundTop);
        expect(planetHeights(shape, usual).cloudsBuried).toBe(false);
    });

    it("counts a region mesh's ground once that stands higher than the ball's, and follows it as it is made taller", () => {
        // A mesh whose highest vertex is at 0.9 of the height map's range and gains 0.8 for each extra "times as tall".
        const regionTop = { height: 0.9, rise: 0.8 };
        // At its own scale the mesh is under the ball's top, which is what the layer clears.
        expect(planetHeights(shape, usual, regionTop).groundTop).toBeCloseTo(5.3, 9);
        let last = 0;
        for (const regionHeightScale of [1, 1.5, 2, 3, 8]) {
            const heights = planetHeights(shape, { ...usual, regionHeightScale }, regionTop);
            // The shader's own sum for the mesh's highest vertex: bottom + relief x (height + (scale - 1) x rise).
            const drawn = 5.2 + 0.1 * (0.9 + (regionHeightScale - 1) * 0.8);
            expect(heights.groundTop).toBeGreaterThanOrEqual(drawn - 1e-9);
            expect(heights.cloudBase).toBeGreaterThan(drawn);
            expect(heights.cloudBase).toBeGreaterThanOrEqual(last);
            last = heights.cloudBase;
        }
        expect(planetHeights(shape, { ...usual, regionHeightScale: 3 }, regionTop).groundTop).toBeCloseTo(5.2 + 0.1 * 2.5, 9);
        // The ball's own size is the same whatever the region does: shots and clearances keep their meaning.
        expect(planetHeights(shape, { ...usual, regionHeightScale: 3 }, regionTop).top).toBeCloseTo(5.3, 9);
    });
});
