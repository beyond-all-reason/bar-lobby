// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The star field: where each star is, how bright and what colour, and the faint glow of the band of stars too far
// to tell apart. It is worked out once from a seed and handed to the graphics card, the stars as one batch and the
// glow as one small picture; nothing here runs again while the scene plays. The stars are directions, not places,
// so no move of the camera shifts them: only turning the view does.
//
// A star is drawn as a point of light, not a disc. Every star has the same shape (see STAR_VERTEX): a middle
// narrower than a pixel that holds most of its light, and a wide, low skirt that holds the rest. Only the amount
// of light differs, and it differs enormously: most stars are dust at the edge of seeing, some reach full white at
// one pixel, and a few have many times more light than a pixel can show. Theirs spills into the skirt, which is
// what makes a bright star look bright: a hard white middle with a glow round it, in its own colour.
//
// Every number that shapes the look of the sky is in STARS, below. As they stand they make a sparse sky: deep, quiet
// space with a few clear stars and a little dust, a backdrop for the planets and no more. The fuller skies it has
// had are kept as skies to start from in the sky panel (SKY_PRESETS in ../sky).

import { bell, gridChance, seeded } from "./seeded";
import type { Vec3 } from "../rig";

export const STARS = {
    /** Which sky this is. Another number is another sky, as good as this one. */
    seed: 7,
    /**
     * How many stars in the whole sky reach full white or more. Every other number of stars follows from this one by
     * the law below, so it is more or less of everything: twice as many bright stars, and twice the dust too. At the
     * usual lens about one star in twenty is in view at once: some twenty of these.
     */
    bright: 380,
    /**
     * How quickly stars thin out as they get brighter: of the stars brighter than some light, the share that are
     * also ten times brighter still is one in ten to this power. 1 is the night sky's own; higher leaves fewer very
     * bright stars and more dust for each star that reaches full white.
     */
    thinning: 1,
    /**
     * Light of the faintest star drawn and of the brightest. 1 is a star that just reaches full white at its middle
     * in a view 1080 high; what a star has above that spills into the glow round it. A lower faintest draws the dust
     * deeper: more stars, each fainter. With the numbers here about 18,500 stars are drawn.
     */
    faintest: 0.006,
    brightest: 60,
    /**
     * Stars fainter than this light are the dust, and the share of the dust that is drawn: 1 is all of it, 0 none.
     * Most of it is left out: all of it makes a busy field of the sky, however few the bright stars.
     */
    dustBelow: 0.1,
    dust: 0.25,
    /** Never more stars than this, however deep the faintest is set: the faintest of them are left out. */
    most: 400000,
    /** Radius of a star's middle, in real pixels of the picture whatever its size. Under a half is a pinpoint; 1 is a soft dot. */
    core: 0.42,
    /** Share of a star's light that goes into the skirt round its middle. It only shows round stars brighter than about 1. */
    spill: 0.25,
    /** How wide the skirt is, in pixels of a view 1080 high: the distance at which it has fallen to about a third. */
    spillWidth: 2,
    /** The skirt is drawn out to where its light falls to this (0..1 in linear light), and at most this many pixels of a view 1080 high. */
    spillFloor: 0.002,
    spillReach: 90,
    /** Temperature of the coolest (orange) and hottest (blue-white) stars, in kelvin. */
    coolest: 3000,
    hottest: 16000,
    /** Above 1 leans the mix towards hot stars, below 1 towards cool ones; 1 spreads them evenly. */
    hotLean: 1.7,
    /** How strongly the faintest and the brightest stars take their temperature's colour: 0 is white, 1 the full colour. */
    colour: 0.5,
    colourBright: 0.9,
    /** The slow, uneven change in the light of the brighter stars. */
    twinkle: {
        /** The most a star's light rises and falls, as a share of it. 0 holds every star still. */
        amount: 0.07,
        /** Stars fainter than this light are held still; at ten times it a star takes the whole amount. */
        above: 0.2,
        /** Seconds a rise and fall takes, slowest and quickest; each star has its own, and a second slower one mixed in. */
        slowest: 9,
        quickest: 3.5,
        /** How much a star's colour leans warmer and cooler as it changes, as a share. */
        colour: 0.05,
    },
    /** The band of crowded stars across the sky. */
    band: {
        /** Share of the stars that belong to the band; the rest are spread evenly. The brightest mostly stay out of it. */
        share: 0.45,
        /** Half-thickness of the band at its thinnest, in degrees. */
        width: 5.5,
        /** How far the band is tipped from the level of the map, in degrees, and which way round (a compass bearing) it tips. */
        tilt: 28,
        turn: 40,
        /** Where along the band it is richest, in degrees round from where it crosses the level of the map. */
        centre: 70,
        /** How many times more crowded, and how many times thicker, the band is at its richest than opposite. */
        bulge: 3,
        swell: 1.8,
        /** 0..1: how broken the band is into clouds of stars with dark gaps between. 0 is a smooth band. */
        patches: 0.75,
        /** Size of those clouds and gaps, in degrees. */
        patchSize: 11,
    },
    /** Knots of stars: a few places in the sky where stars gather closely, most of them along the band. */
    knots: {
        /** How many knots there are in the whole sky (none, as it stands), and the share of all the stars that sit in one. */
        count: 0,
        share: 0.012,
        /** How wide a knot is, smallest and largest, in degrees. */
        size: [0.5, 2.2],
    },
    /**
     * A smooth glow along the band, under the stars. It is left out (strength 0): seen in the client it reads as smoke
     * and takes the black out of the sky, and the band is better made of the dust of faint stars alone.
     */
    haze: {
        /** Light of the glow where it is strongest, 0..1 in linear light. 0 leaves it out; 0.02 is plain to see. */
        strength: 0,
        /** How many times thicker than the band of stars the glow spreads. */
        spread: 1,
        /** 0..1: how dark the lane of dust is that wanders along the middle of the glow. 0 leaves it out. */
        lane: 0.75,
        /** Colour of the glow at the band's richest part and away from it, as red, green and blue in linear light. */
        warm: [1, 0.8, 0.58] as Vec3,
        cool: [0.62, 0.78, 1] as Vec3,
    },
};
export type StarLook = typeof STARS;

export interface StarField {
    count: number;
    /** Unit direction to each star, three numbers a star. Brightest first. */
    directions: Float32Array;
    /** Each star's colour in linear light, its strongest channel at 1. */
    colors: Float32Array;
    /** Per star: its light (see STARS.faintest), and a number of its own in 0..1 that sets the pace of its twinkle. */
    lights: Float32Array;
}

/**
 * How a star's light is shared out among pixels. Its middle is a bell curve of radius STARS.core; a pixel gets the
 * part of that curve lying over its own square, which is worked out exactly from how much of a bell curve lies
 * below a point. The fit below (Abramowitz and Stegun's) is good to a part in two thousand, and is what the star
 * program uses too, so the sums here are the sums on screen.
 */
export const BELL_FIT = [0.278393, 0.230389, 0.000972, 0.078108] as const;

/** The share of a bell curve lying below x, where x is measured in root-two times the curve's radius. */
export function bellBelow(x: number): number {
    const a = Math.abs(x);
    const d = (1 + a * (BELL_FIT[0] + a * (BELL_FIT[1] + a * (BELL_FIT[2] + a * BELL_FIT[3])))) ** 4;
    return 0.5 + 0.5 * Math.sign(x) * (1 - 1 / d);
}

/** One over root-two times the radius of a star's middle: what the bell curve is measured in. Never narrower than a fifth of a pixel. */
export const starNarrow = (look: StarLook = STARS) => 1 / (Math.SQRT2 * Math.max(0.2, look.core));

/** Along one line of pixels: the share of a star's middle that falls in the pixel whose centre is `off` pixels from the star. */
export function pixelShare(off: number, look: StarLook = STARS): number {
    return bellBelow((off + 0.5) * starNarrow(look)) - bellBelow((off - 0.5) * starNarrow(look));
}

/** The share of a star's light kept in its middle; the rest is its skirt. */
export const starKept = (look: StarLook = STARS) => 1 - Math.min(0.9, Math.max(0, look.spill));

/** A star's whole light, for a light of 1: enough that its middle, sat dead on a pixel, is full white there. */
export const starWhole = (look: StarLook = STARS) => 1 / (starKept(look) * pixelShare(0, look) ** 2);

/** What the star program is told of the look: see STAR_VERTEX and STAR_FRAGMENT for how each is used. */
export function starUniforms(look: StarLook = STARS) {
    return {
        /** What the middle's bell curve is measured in, and the share of a star's light kept in the middle. */
        middle: [starNarrow(look), starKept(look)] as [number, number],
        /** A star's whole light for a light of 1, the share of it in the skirt, the skirt's width and the light at which it stops being drawn. */
        spill: [starWhole(look), 1 - starKept(look), Math.max(0.2, look.spillWidth), Math.max(1e-5, look.spillFloor)] as [number, number, number, number],
        reach: look.spillReach,
        /** The twinkle: the most it changes a star's light, the light above which it starts, and its slowest and quickest pace in seconds. */
        twinkle: [Math.min(0.5, Math.max(0, look.twinkle.amount)), Math.max(1e-6, look.twinkle.above), Math.max(0.1, look.twinkle.slowest), Math.max(0.1, look.twinkle.quickest)] as [
            number,
            number,
            number,
            number,
        ],
        lean: look.twinkle.colour,
    };
}

/** How many stars the law gives a look, before any dust is left out. */
export function starsByLaw(look: StarLook = STARS): number {
    const all = Math.max(0, look.bright) * Math.pow(Math.max(1e-6, look.faintest), -Math.max(0.05, look.thinning));
    return Math.max(0, Math.floor(Math.min(look.most, all)));
}

/**
 * A star's own run of chances. Each star has one, started from the sky's seed and the star's place in the list, so
 * a star is the same whatever the others are: a change to one setting leaves the rest of the sky where it was.
 */
let run = 0;
function startRun(seed: number, star: number): void {
    let h = (seed ^ Math.imul(star + 1, 0x9e3779b1)) | 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    run = (h ^ (h >>> 16)) >>> 0;
}
function chance(): number {
    run = (run + 0x6d2b79f5) >>> 0;
    let t = Math.imul(run ^ (run >>> 15), 1 | run);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const RAD = Math.PI / 180;
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * The colour of something glowing at a temperature, in linear light with its strongest channel at 1. A fit to the
 * colours of hot bodies between 1000 and 40000 kelvin (Tanner Helland's), good to the eye.
 */
export function temperatureColor(kelvin: number): Vec3 {
    const t = Math.min(400, Math.max(10, kelvin / 100));
    const red = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
    const green = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    const blue = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
    const linear = [red, green, blue].map((channel) => Math.pow(clamp01(channel / 255), 2.2));
    const top = Math.max(...linear);
    return [linear[0] / top, linear[1] / top, linear[2] / top];
}

/** The glow's picture: how many points round the band and across it, and how far either side of the band it reaches, in degrees. */
export const HAZE_ROUND = 768;
export const HAZE_ACROSS = 192;
export const HAZE_REACH = 45;

/** Smooth lumps in 0..1 over space, the same every time for the same seed: what breaks the band into clouds. */
function lumps(x: number, y: number, z: number, seed: number): number {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const fx = smooth(x - ix);
    const fy = smooth(y - iy);
    const fz = smooth(z - iz);
    const near =
        (gridChance(ix, iy, iz, seed) * (1 - fx) + gridChance(ix + 1, iy, iz, seed) * fx) * (1 - fy) + (gridChance(ix, iy + 1, iz, seed) * (1 - fx) + gridChance(ix + 1, iy + 1, iz, seed) * fx) * fy;
    const far =
        (gridChance(ix, iy, iz + 1, seed) * (1 - fx) + gridChance(ix + 1, iy, iz + 1, seed) * fx) * (1 - fy) +
        (gridChance(ix, iy + 1, iz + 1, seed) * (1 - fx) + gridChance(ix + 1, iy + 1, iz + 1, seed) * fx) * fy;
    return near * (1 - fz) + far * fz;
}

/** The band's axes: its pole, the direction of its richest part, and the direction a quarter of the way round from that. */
export function bandAxes(band: StarLook["band"]): { pole: Vec3; centre: Vec3; side: Vec3 } {
    const [tilt, turn, along] = [band.tilt * RAD, band.turn * RAD, band.centre * RAD];
    const pole: Vec3 = [Math.sin(tilt) * Math.sin(turn), Math.cos(tilt), Math.sin(tilt) * Math.cos(turn)];
    // Where the band crosses the level of the map; any level direction for a band that is not tipped at all.
    const cross: Vec3 = [pole[2], 0, -pole[0]];
    const length = Math.hypot(cross[0], cross[2]);
    const node: Vec3 = length > 1e-6 ? [cross[0] / length, 0, cross[2] / length] : [1, 0, 0];
    const quarter: Vec3 = [pole[1] * node[2] - pole[2] * node[1], pole[2] * node[0] - pole[0] * node[2], pole[0] * node[1] - pole[1] * node[0]];
    const centre = node.map((v, i) => v * Math.cos(along) + quarter[i] * Math.sin(along)) as Vec3;
    const side: Vec3 = [pole[1] * centre[2] - pole[2] * centre[1], pole[2] * centre[0] - pole[0] * centre[2], pole[0] * centre[1] - pole[1] * centre[0]];
    return { pole, centre, side };
}

/** How rich the band is at an angle round it from its richest part: 1 there, 0 opposite. */
const richness = (round: number) => (0.5 + 0.5 * Math.cos(round)) * (0.5 + 0.5 * Math.cos(round));

/** The lumpiness of the band at a direction, 0..1 and about a half on average: high inside a cloud of stars, low in a gap. */
function cloudiness(x: number, y: number, z: number, look: StarLook): number {
    const scale = 1 / Math.max(1e-3, look.band.patchSize * RAD);
    return 0.65 * lumps(x * scale, y * scale, z * scale, look.seed) + 0.35 * lumps(x * scale * 2.3, y * scale * 2.3, z * scale * 2.3, look.seed + 1);
}

/** 0..1: how much of the band's stars are left at a direction once it is broken into clouds; 1 inside a cloud. */
function cloudAt(at: Vec3, look: StarLook): number {
    return 1 - clamp01(look.band.patches) * (1 - smooth(clamp01((cloudiness(at[0], at[1], at[2], look) - 0.38) / 0.24)));
}

/**
 * The band's glow as a picture laid along the band: across it, the band's whole way round; down it, from HAZE_REACH
 * degrees one side of the band to as far the other. Four numbers a point, 0..255: the glow's strength, how much of
 * the warm colour it takes, and two spare. It gathers in the same clouds as the stars of the band, with finer
 * wisps inside them and a lane of dust wandering along the middle.
 */
export function makeHaze(look: StarLook = STARS): { width: number; height: number; data: Uint8Array } {
    const [width, height] = [HAZE_ROUND, HAZE_ACROSS];
    const data = new Uint8Array(width * height * 4);
    const { pole, centre, side } = bandAxes(look.band);
    const band = look.band;
    const scale = 1 / Math.max(1e-3, band.patchSize * RAD);
    const patches = clamp01(band.patches);
    const lane = clamp01(look.haze.lane);
    for (let column = 0; column < width; column++) {
        const round = ((column + 0.5) / width - 0.5) * 2 * Math.PI;
        const rich = richness(round);
        const thick = band.width * RAD * (1 + (band.swell - 1) * rich) * Math.max(0.01, look.haze.spread);
        const crowd = (1 + (band.bulge - 1) * rich) / Math.max(1, band.bulge);
        const [cos, sin] = [Math.cos(round), Math.sin(round)];
        const [rx, ry, rz] = [cos * centre[0] + sin * side[0], cos * centre[1] + sin * side[1], cos * centre[2] + sin * side[2]];
        // Where the lane of dust runs at this point round the band: it wanders either side of the middle.
        const wander = (lumps(rx * scale * 1.3, ry * scale * 1.3, rz * scale * 1.3, look.seed + 3) - 0.5) * 1.6 * thick;
        for (let row = 0; row < height; row++) {
            const off = ((row + 0.5) / height - 0.5) * 2 * HAZE_REACH * RAD;
            const fall = Math.exp(-0.5 * (off / thick) * (off / thick));
            const i = (row * width + column) * 4;
            data[i + 1] = Math.round(255 * rich);
            data[i + 3] = 255;
            if (fall < 0.004) continue;
            const [level, lift] = [Math.cos(off), Math.sin(off)];
            const [x, y, z] = [level * rx + lift * pole[0], level * ry + lift * pole[1], level * rz + lift * pole[2]];
            const cloud = 1 - patches * (1 - smooth(clamp01((cloudiness(x, y, z, look) - 0.34) / 0.3)));
            const wisps = 0.45 + 1.1 * lumps(x * scale * 5.3, y * scale * 5.3, z * scale * 5.3, look.seed + 2);
            const across = (off - wander) / (0.3 * thick);
            const dust = lane * Math.exp(-across * across) * smooth(clamp01((lumps(x * scale * 2.1, y * scale * 2.1, z * scale * 2.1, look.seed + 4) - 0.25) / 0.35));
            // Nothing at the picture's two edges, so the glow ends inside it.
            const ends = smooth(clamp01((1 - Math.abs(off) / (HAZE_REACH * RAD)) * 4));
            data[i] = Math.round(255 * clamp01(fall * crowd * cloud * wisps * (1 - dust) * ends));
        }
    }
    return { width, height, data };
}

/** Across the band and round it, in whole degrees: how much of the band's stars are left there once it is broken into clouds. */
function cloudTable(look: StarLook, axes: ReturnType<typeof bandAxes>): { reach: number; left: Float32Array } {
    const reach = 60;
    const left = new Float32Array(360 * (2 * reach + 1));
    for (let round = 0; round < 360; round++) {
        const [cos, sin] = [Math.cos((round - 180) * RAD), Math.sin((round - 180) * RAD)];
        for (let off = -reach; off <= reach; off++) {
            const [level, lift] = [Math.cos(off * RAD), Math.sin(off * RAD)];
            const at: Vec3 = [
                level * (cos * axes.centre[0] + sin * axes.side[0]) + lift * axes.pole[0],
                level * (cos * axes.centre[1] + sin * axes.side[1]) + lift * axes.pole[1],
                level * (cos * axes.centre[2] + sin * axes.side[2]) + lift * axes.pole[2],
            ];
            left[round * (2 * reach + 1) + off + reach] = cloudAt(at, look);
        }
    }
    return { reach, left };
}

/** How bright a light is on a fixed scale of 0 (dust) to 1 (the very brightest), whatever the look's own limits are. */
const standing = (light: number) => clamp01((Math.log10(light) + 2.2) / 4.5);

/**
 * Make the whole sky's stars from the look's seed. The same look gives the same stars, number for number, and they
 * are listed brightest first. `count` in what comes back is how many were made, which the look does not say outright.
 */
export function makeStars(look: StarLook = STARS): StarField {
    const lawful = starsByLaw(look);
    const band = look.band;
    const axes = bandAxes(band);
    const { pole, centre, side } = axes;
    const clouds = cloudTable(look, axes);
    const directions = new Float32Array(lawful * 3);
    const colors = new Float32Array(lawful * 3);
    const lights = new Float32Array(lawful * 2);

    // A run of temperatures to pick from, evenly spread in the measure colour follows (one over temperature), and
    // which of them each of a thousand even chances picks: that is where the lean towards hot or cool comes in.
    const shades = 64;
    const palette = Array.from({ length: shades }, (_, i) => temperatureColor(1 / (1 / look.hottest + (i / (shades - 1)) * (1 / look.coolest - 1 / look.hottest)))).flat();
    const picks = Uint8Array.from({ length: 1024 }, (_, i) => Math.min(shades - 1, Math.floor(Math.pow((i + 0.5) / 1024, Math.max(0.01, look.hotLean)) * shades)));
    // The knots: each a place and a width. Most lie in the band. They have a run of chances of their own, so the
    // first few are the same however many there are.
    const random = seeded(look.seed);
    const knots = Array.from({ length: Math.max(0, Math.floor(look.knots.count)) }, () => {
        const round = (random() * 2 - 1) * Math.PI;
        const off = random() < 0.7 ? bell(random) * band.width * RAD : Math.asin(random() * 2 - 1);
        const [level, lift, cos, sin] = [Math.cos(off), Math.sin(off), Math.cos(round), Math.sin(round)];
        const at = [0, 1, 2].map((axis) => level * (cos * centre[axis] + sin * side[axis]) + lift * pole[axis]) as Vec3;
        // Two directions square to the knot's own, to scatter its stars along.
        const across: Vec3 = Math.abs(at[1]) < 0.9 ? [at[2], 0, -at[0]] : [0, at[2], -at[1]];
        const length = Math.hypot(...across);
        const first = across.map((v) => v / length) as Vec3;
        const second: Vec3 = [at[1] * first[2] - at[2] * first[1], at[2] * first[0] - at[0] * first[2], at[0] * first[1] - at[1] * first[0]];
        return { at, first, second, width: (look.knots.size[0] + (look.knots.size[1] - look.knots.size[0]) * random()) * RAD };
    });
    const knotted = knots.length > 0 ? clamp01(look.knots.share) : 0;
    const bright = Math.max(1e-6, look.bright);
    const steep = -1 / Math.max(0.05, look.thinning);
    const dust = clamp01(look.dust);
    const banded = clamp01(band.share);
    const thick = band.width * RAD;
    const crowding = Math.max(1, band.bulge);
    const columns = 2 * clouds.reach + 1;
    let made = 0;
    for (let i = 0; i < lawful; i++) {
        // Each star takes its turn along the law that says how many are how bright: the first are the brightest.
        // Its chances are drawn in the same order whatever the look, so each settles the same thing every time.
        startRun(look.seed, i);
        const byLaw = Math.pow((i + chance()) / bright, steep);
        const light = Math.min(look.brightest, byLaw);
        const kept = chance();
        const own = chance();
        const shade = picks[Math.floor(chance() * 1024)] * 3;
        const inKnot = chance();
        const inBand = chance();
        if (light < look.dustBelow && kept >= dust) continue;
        // By the law's light, not the light it is held to: a lower top end dims the brightest and moves none of them.
        const rank = standing(byLaw);
        let x = 0;
        let y = 0;
        let z = 1;
        if (inKnot < knotted) {
            // In a knot: close round its middle, thinning outwards.
            const knot = knots[Math.floor(chance() * knots.length)];
            const a = bell(chance) * knot.width;
            const b = bell(chance) * knot.width;
            x = knot.at[0] + a * knot.first[0] + b * knot.second[0];
            y = knot.at[1] + a * knot.first[1] + b * knot.second[1];
            z = knot.at[2] + a * knot.first[2] + b * knot.second[2];
            const length = Math.sqrt(x * x + y * y + z * z);
            x /= length;
            y /= length;
            z /= length;
        } else if (inBand < banded * (1 - 0.75 * rank)) {
            // The brightest are the near ones, which lie every way; the faint far ones make up the band.
            // A few tries at a place: fewer land opposite the richest part, and fewer in the gaps between the clouds.
            let round = 0;
            let off = 0;
            for (let attempt = 0; attempt < 10; attempt++) {
                round = (chance() * 2 - 1) * Math.PI;
                const rich = richness(round);
                off = Math.max(-1.5, Math.min(1.5, bell(chance) * thick * (1 + (band.swell - 1) * rich)));
                const column = Math.min(359, Math.floor(round / RAD + 180));
                const row = Math.max(-clouds.reach, Math.min(clouds.reach, Math.round(off / RAD))) + clouds.reach;
                if (chance() < ((1 + (band.bulge - 1) * rich) / crowding) * clouds.left[column * columns + row]) break;
            }
            const level = Math.cos(off);
            const lift = Math.sin(off);
            const cos = Math.cos(round);
            const sin = Math.sin(round);
            x = level * (cos * centre[0] + sin * side[0]) + lift * pole[0];
            y = level * (cos * centre[1] + sin * side[1]) + lift * pole[1];
            z = level * (cos * centre[2] + sin * side[2]) + lift * pole[2];
        } else {
            y = chance() * 2 - 1;
            const angle = chance() * Math.PI * 2;
            const level = Math.sqrt(1 - y * y);
            x = level * Math.cos(angle);
            z = level * Math.sin(angle);
        }
        // The brightest wear the most colour: it is their glow that shows it.
        const colour = clamp01(look.colour + (look.colourBright - look.colour) * rank * rank);
        directions[made * 3] = x;
        directions[made * 3 + 1] = y;
        directions[made * 3 + 2] = z;
        colors[made * 3] = 1 - colour + colour * palette[shade];
        colors[made * 3 + 1] = 1 - colour + colour * palette[shade + 1];
        colors[made * 3 + 2] = 1 - colour + colour * palette[shade + 2];
        lights[made * 2] = light;
        lights[made * 2 + 1] = own;
        made++;
    }
    // Only as long as the stars made, when dust was left out.
    return made === lawful
        ? { count: made, directions, colors, lights }
        : { count: made, directions: directions.slice(0, made * 3), colors: colors.slice(0, made * 3), lights: lights.slice(0, made * 2) };
}
