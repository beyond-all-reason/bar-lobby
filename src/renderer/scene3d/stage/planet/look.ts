// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// What of a planet's look is its own to set, beside the renderer's settings in its `config`: how tall its ground is
// drawn, and its air. A planet.json may carry any of these at its top level, and a planet whose file says nothing
// has the figures every planet had before:
//
//     "terrainHeight": 0.25,
//     "regionHeightScale": 1,
//     "air": { "colour": "#84ceea", "amount": 1, "haze": 1, "depth": 0.012, "glow": 2, "sunset": 1 }
//
// (the air's colour and amount, left out, are what the renderer's settings give the planet). Two more things may
// be asked for under "air", and a planet has neither unless its file says so: something in the air that takes part
// of the light out of long beams, and a thin layer high up that gives off light of its own (see AirAbsorb and
// Airglow in atmosphere.ts):
//
//     "absorb": { "colour": "#a0c8ff", "amount": 0.5 },
//     "airglow": { "colour": "#70ff80", "strength": 4, "height": 0.03, "thickness": 0.004, "day": 0.25 }
//
// The scene camera panel can put others in their place while the planet is on show, and gives what it has as this
// same text to paste into the file (see planetTuning.ts). Nothing here is written to the pack.
//
// And the heights that follow from them, worked out in one place: where the ground's top is, and so where the cloud
// layer stands. Clouds lie over ground, so the layer's base is never under the highest ground the planet can draw.
// The renderer's own setting for the cloud sheet puts it wherever its artist had it, which on a planet with tall
// ground is part of the way up the mountains: there the hills came up through the sheet, hid it where they stood
// above it and flickered against it where they met it. The layer now keeps its artist's height where that clears
// the ground, and stands just over the ground's top where it does not, following the ground as it is made taller
// or lower. One case is left alone: a sheet put under even the lowest ground has never been seen, and stays there
// (see planetHeights).

import { AIR_LOOK, colourText } from "./atmosphere";
import type { AirAbsorb, AirLook, Airglow } from "./atmosphere";
import { regionGroundTop } from "./region";
import type { RegionTop } from "./region";

/** Share of the renderer's own terrain and cloud height that is drawn, unless the planet says otherwise; the normal map carries the fine relief. */
export const TERRAIN_HEIGHT = 0.25;
/**
 * How far over the highest ground a cloud layer's base is kept, as a share of that ground's radius. On a planet
 * the size of the Earth this is about two kilometres. (It was 0.001, six kilometres, which from a camera a
 * twentieth of a radius up stood the clouds well off the hills.)
 */
export const CLOUD_CLEAR = 0.0003;

export interface PlanetLook {
    /** Share of the renderer's own terrain height that is drawn, for the planet's ball and its region mesh alike. */
    terrainHeight: number;
    /** How many times as tall the ground of the planet's region mesh stands; 1 is the planet's own scale. */
    regionHeightScale: number;
    air: AirLook;
}

/** The parts of a planet.json that are read here. All may be left out. */
export interface PlanetLookFile {
    /** Share of the renderer's own terrain height that is drawn; TERRAIN_HEIGHT when left out. */
    terrainHeight?: number;
    /** How many times as tall a region mesh's ground stands; in place of what the region itself asks for. */
    regionHeightScale?: number;
    /** The planet's air, where it is not the usual: see AirLook in atmosphere.ts. */
    air?: Partial<Omit<AirLook, "absorb" | "airglow">> & { absorb?: Partial<AirAbsorb>; airglow?: Partial<Airglow> };
}

/** The least and most each setting may be, in a file or from the panel. */
export const LOOK_LIMITS = {
    terrainHeight: [0, 1],
    regionHeightScale: [0, 8],
    air: {
        amount: [0, 60],
        haze: [0, 20],
        depth: [0.002, 0.2],
        glow: [0, 8],
        sunset: [0, 4],
        absorb: { amount: [0, 4] },
        airglow: { strength: [0, 40], height: [0.002, 0.2], thickness: [0.0005, 0.05], day: [0, 1] },
    },
} as const;

/** A number from a file, kept within its limits; `otherwise` if the file has none there. */
function within(value: unknown, [least, most]: readonly [number, number], otherwise: number): number {
    return Math.min(most, Math.max(least, typeof value === "number" && Number.isFinite(value) ? value : otherwise));
}

/**
 * A planet's look from its file. `renderer` is what the renderer's own settings give the planet's air, its amount
 * and the colour of its sky, each used unless the file has its own; `regionAsks` is how tall the planet's region
 * mesh asks its ground to stand.
 */
export function planetLook(file: PlanetLookFile | null | undefined, renderer: { airAmount?: number; airColour?: unknown } = {}, regionAsks = 1): PlanetLook {
    const air = file?.air;
    return {
        terrainHeight: within(file?.terrainHeight, LOOK_LIMITS.terrainHeight, TERRAIN_HEIGHT),
        regionHeightScale: within(file?.regionHeightScale, LOOK_LIMITS.regionHeightScale, within(regionAsks, LOOK_LIMITS.regionHeightScale, 1)),
        air: {
            colour: colourText(air?.colour, colourText(renderer.airColour, AIR_LOOK.colour)),
            amount: within(air?.amount, LOOK_LIMITS.air.amount, within(renderer.airAmount, LOOK_LIMITS.air.amount, AIR_LOOK.amount)),
            haze: within(air?.haze, LOOK_LIMITS.air.haze, AIR_LOOK.haze),
            depth: within(air?.depth, LOOK_LIMITS.air.depth, AIR_LOOK.depth),
            glow: within(air?.glow, LOOK_LIMITS.air.glow, AIR_LOOK.glow),
            sunset: within(air?.sunset, LOOK_LIMITS.air.sunset, AIR_LOOK.sunset),
            absorb: {
                colour: colourText(air?.absorb?.colour, AIR_LOOK.absorb.colour),
                amount: within(air?.absorb?.amount, LOOK_LIMITS.air.absorb.amount, AIR_LOOK.absorb.amount),
            },
            airglow: {
                colour: colourText(air?.airglow?.colour, AIR_LOOK.airglow.colour),
                strength: within(air?.airglow?.strength, LOOK_LIMITS.air.airglow.strength, AIR_LOOK.airglow.strength),
                height: within(air?.airglow?.height, LOOK_LIMITS.air.airglow.height, AIR_LOOK.airglow.height),
                thickness: within(air?.airglow?.thickness, LOOK_LIMITS.air.airglow.thickness, AIR_LOOK.airglow.thickness),
                day: within(air?.airglow?.day, LOOK_LIMITS.air.airglow.day, AIR_LOOK.airglow.day),
            },
        },
    };
}

/** A copy of a look that shares nothing with it. */
export function copyLook(look: PlanetLook): PlanetLook {
    return { terrainHeight: look.terrainHeight, regionHeightScale: look.regionHeightScale, air: { ...look.air, absorb: { ...look.air.absorb }, airglow: { ...look.air.airglow } } };
}

/** Whether two looks draw the same planet. */
export function sameLook(a: PlanetLook, b: PlanetLook): boolean {
    return (
        a.terrainHeight === b.terrainHeight &&
        a.regionHeightScale === b.regionHeightScale &&
        a.air.colour === b.air.colour &&
        a.air.amount === b.air.amount &&
        a.air.haze === b.air.haze &&
        a.air.depth === b.air.depth &&
        a.air.glow === b.air.glow &&
        a.air.sunset === b.air.sunset &&
        a.air.absorb.colour === b.air.absorb.colour &&
        a.air.absorb.amount === b.air.absorb.amount &&
        a.air.airglow.colour === b.air.airglow.colour &&
        a.air.airglow.strength === b.air.airglow.strength &&
        a.air.airglow.height === b.air.airglow.height &&
        a.air.airglow.thickness === b.air.airglow.thickness &&
        a.air.airglow.day === b.air.airglow.day
    );
}

/**
 * A look as the text to paste into a planet.json, at its top level: only what the planet has, so no region height
 * for a planet with no region mesh, no air for one without, and no absorber or airglow where there is none of it.
 */
export function lookText(look: PlanetLook, has: { regionMesh: boolean; air: boolean }): string {
    const tidy = (value: number) => Math.round(value * 10000) / 10000;
    const file: PlanetLookFile = { terrainHeight: tidy(look.terrainHeight) };
    if (has.regionMesh) file.regionHeightScale = tidy(look.regionHeightScale);
    if (has.air) {
        const { absorb, airglow } = look.air;
        file.air = { colour: look.air.colour, amount: tidy(look.air.amount), haze: tidy(look.air.haze), depth: tidy(look.air.depth), glow: tidy(look.air.glow), sunset: tidy(look.air.sunset) };
        if (absorb.amount > 0) file.air.absorb = { colour: absorb.colour, amount: tidy(absorb.amount) };
        if (airglow.strength > 0)
            file.air.airglow = { colour: airglow.colour, strength: tidy(airglow.strength), height: tidy(airglow.height), thickness: tidy(airglow.thickness), day: tidy(airglow.day) };
    }
    return JSON.stringify(file, null, 4);
}

/** What of a planet's shape comes from the renderer's settings, in the renderer's units. */
export interface PlanetShape {
    /** The radius of the planet's ball before its ground is raised. */
    radius: number;
    /** Ground runs from `bias` to `bias + fullRelief` above that radius at the renderer's own height. */
    bias: number;
    fullRelief: number;
    /** Where the renderer puts the cloud sheet, at its own terrain height. */
    cloudsSize: number;
}

export interface PlanetHeights {
    /** The radius of the lowest ground, and how far the highest of the ball's stands above it. */
    bottom: number;
    relief: number;
    /** The radius of the top of the ball's terrain, which is drawn at the body's radius. */
    top: number;
    /** The radius of the ground taken as standing along the planet's edge: the middle of the ball's range. */
    skyline: number;
    /** The radius of the highest ground that can be drawn: the ball's top, or the region mesh's where that is higher. */
    groundTop: number;
    /** The radius of the cloud layer's base. */
    cloudBase: number;
    /** Whether the cloud layer is where its artist put it and under all the ground, so that none of it shows. */
    cloudsBuried: boolean;
}

/**
 * A shell's radius with the terrain drawn at `share` of its height: one inside the terrain's range keeps its share
 * of the way up, one above it keeps its height above the top.
 */
export function loweredRadius(radius: number, shape: PlanetShape, share: number): number {
    const bottom = shape.radius + shape.bias;
    if (shape.fullRelief <= 0 || radius <= bottom) return radius;
    return radius >= bottom + shape.fullRelief ? radius - shape.fullRelief * (1 - share) : bottom + (radius - bottom) * share;
}

/**
 * The heights of a planet drawn with a look. `regionTop` is how high the planet's region mesh can stand, if it has
 * one: it counts whether or not the mesh is on show, so the clouds do not move as the camera comes in.
 */
export function planetHeights(shape: PlanetShape, look: Pick<PlanetLook, "terrainHeight" | "regionHeightScale">, regionTop: RegionTop | null = null): PlanetHeights {
    const bottom = shape.radius + shape.bias;
    const relief = Math.max(0, shape.fullRelief) * look.terrainHeight;
    // The ball's ground goes to the top of its height map's range. A region mesh's can go past it once made taller.
    const highest = Math.max(1, regionTop ? regionGroundTop(regionTop, look.regionHeightScale) : 0);
    const groundTop = bottom + relief * highest;
    // Where the artist had the sheet, come down with the ground.
    const asMade = loweredRadius(shape.cloudsSize, shape, look.terrainHeight);
    // A sheet under the lowest ground is inside the planet, where the renderer hides it too: the planet is drawn
    // without clouds, whatever its cloud map holds. Lifting it clear of the ground would put clouds on a planet that
    // has never shown any, so it is left where it is.
    const cloudsBuried = asMade < bottom;
    return {
        bottom,
        relief,
        top: Math.max(1, bottom + relief),
        skyline: bottom + relief / 2,
        groundTop,
        cloudBase: cloudsBuried ? asMade : Math.max(asMade, groundTop * (1 + CLOUD_CLEAR)),
        cloudsBuried,
    };
}

/**
 * Where a cloud layer is drawn, in the renderer's units: the radius of the ball that is drawn, and of the layer's
 * middle, which is where the shadows it casts come from. A layer with depth (`deep`, as a share of its base's
 * radius) stands up from its base and is drawn as its top; a plain sheet is its base.
 */
export function cloudLayer(heights: Pick<PlanetHeights, "cloudBase">, deep: number): { drawn: number; middle: number } {
    return { drawn: heights.cloudBase * (1 + deep), middle: heights.cloudBase * (1 + deep / 2) };
}
