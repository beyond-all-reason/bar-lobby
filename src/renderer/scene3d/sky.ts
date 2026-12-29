// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The sky's look as an artist sets it: a short list of plain numbers for the stars, each named for what it does.
//
// The numbers come from the pack's planets folder, in an optional file sky.json:
//
//     { "stars": { "bright": 380, "thinning": 1, "dust": 0.25, ... } }
//
// Every number may be left out, and so may the file: what is left out is as the code has it (STARS in
// stage/stars.ts, which is also where each number is explained in full). A number that cannot be used is ignored,
// and said once. The file has a block of its own for the stars so that others can sit beside it later.
//
// While the client runs, the sky panel can put other numbers in place of the pack's, and the stage takes them up on
// its next frame. The panel gives the numbers on show as the text of the file. Nothing is written to the pack.

import { reactive, toRaw } from "vue";
import { STARS } from "@renderer/scene3d/stage/stars";
import type { StarLook } from "@renderer/scene3d/stage/stars";

/** The stars' look, as sky.json gives it. */
export interface SkyStars {
    /** Which sky this is: another whole number is another sky of the same kind. */
    seed: number;
    /** How many stars in the whole sky reach full white. Everything else follows: it is more or less of everything. */
    bright: number;
    /** How quickly stars thin out as they brighten. Higher: fewer very bright stars, and more dust for each bright one. */
    thinning: number;
    /** The share of the fine dust (stars under a tenth of full white) that is drawn. */
    dust: number;
    /** Light of the brightest star, where 1 is full white at one pixel. What is above 1 becomes its glow. */
    brightest: number;
    /** Light of the faintest star drawn. Lower draws the dust deeper: more of it, and fainter. */
    faintest: number;
    /** The share of a star's light that goes into the glow round it. It shows only round the bright ones. */
    glow: number;
    /** How wide that glow is, in pixels of a view 1080 high. */
    glowWidth: number;
    /** Radius of a star's middle in real pixels: under a half is a pinpoint, 1 a soft dot. */
    core: number;
    /** How much of its own colour the dust takes, and how much the brightest stars take: 0 is white. */
    colour: number;
    colourBright: number;
    /** The most the brighter stars' light rises and falls, as a share of it, and how many times quicker than usual. */
    twinkle: number;
    twinklePace: number;
    /** The share of the stars that crowd into the band across the sky, and the band's half-thickness in degrees. */
    band: number;
    bandWidth: number;
    /** How many knots of closely gathered stars there are. */
    knots: number;
    /** Light of a smooth glow along the band, under the stars. 0 leaves it out. */
    bandGlow: number;
}

export type SkyKey = keyof SkyStars;

/** What a number may be: its least and most, the step the panel moves it by, and whether it must be whole. */
interface SkyLimit {
    least: number;
    most: number;
    step: number;
    whole?: boolean;
    /** Whether a change to it needs no star made again: the stage takes it up at once, as a slider moves. */
    live?: boolean;
}

export const SKY_LIMITS: Record<SkyKey, SkyLimit> = {
    seed: { least: 0, most: 9999, step: 1, whole: true },
    bright: { least: 100, most: 4000, step: 50 },
    thinning: { least: 0.6, most: 1.6, step: 0.01 },
    dust: { least: 0, most: 1, step: 0.01 },
    brightest: { least: 5, most: 500, step: 5 },
    faintest: { least: 0.002, most: 0.05, step: 0.001 },
    glow: { least: 0, most: 0.7, step: 0.01, live: true },
    glowWidth: { least: 1, most: 8, step: 0.1, live: true },
    core: { least: 0.3, most: 1.2, step: 0.01, live: true },
    colour: { least: 0, most: 1, step: 0.01 },
    colourBright: { least: 0, most: 1, step: 0.01 },
    twinkle: { least: 0, most: 0.3, step: 0.01, live: true },
    twinklePace: { least: 0.25, most: 4, step: 0.05, live: true },
    band: { least: 0, most: 0.9, step: 0.01 },
    bandWidth: { least: 2, most: 20, step: 0.5 },
    knots: { least: 0, most: 40, step: 1, whole: true },
    bandGlow: { least: 0, most: 0.06, step: 0.001, live: true },
};

export const SKY_KEYS = Object.keys(SKY_LIMITS) as SkyKey[];

/** The code's own sky: what a pack with no sky.json gets. A sparse one: deep, quiet space with a few clear stars. */
export const SKY_DEFAULTS: Readonly<SkyStars> = Object.freeze({
    seed: STARS.seed,
    bright: STARS.bright,
    thinning: STARS.thinning,
    dust: STARS.dust,
    brightest: STARS.brightest,
    faintest: STARS.faintest,
    glow: STARS.spill,
    glowWidth: STARS.spillWidth,
    core: STARS.core,
    colour: STARS.colour,
    colourBright: STARS.colourBright,
    twinkle: STARS.twinkle.amount,
    twinklePace: 1,
    band: STARS.band.share,
    bandWidth: STARS.band.width,
    knots: STARS.knots.count,
    bandGlow: STARS.haze.strength,
});

/** The whole look the stars are made from, for an artist's numbers: theirs laid over the code's. */
export function starLookOf(stars: SkyStars): StarLook {
    const pace = Math.max(0.01, stars.twinklePace);
    return {
        ...STARS,
        seed: stars.seed,
        bright: stars.bright,
        thinning: stars.thinning,
        dust: stars.dust,
        brightest: stars.brightest,
        faintest: stars.faintest,
        spill: stars.glow,
        spillWidth: stars.glowWidth,
        core: stars.core,
        colour: stars.colour,
        colourBright: stars.colourBright,
        twinkle: { ...STARS.twinkle, amount: stars.twinkle, slowest: STARS.twinkle.slowest / pace, quickest: STARS.twinkle.quickest / pace },
        band: { ...STARS.band, share: stars.band, width: stars.bandWidth },
        knots: { ...STARS.knots, count: stars.knots },
        haze: { ...STARS.haze, strength: stars.bandGlow },
    };
}

/** Whether going from one set of numbers to another means making the stars again, or only telling the program. */
export function skyRemakes(from: SkyStars, to: SkyStars): boolean {
    return SKY_KEYS.some((key) => !SKY_LIMITS[key].live && from[key] !== to[key]);
}

/**
 * Read what sky.json gave. Whatever can be used is laid over the code's own; the rest is listed, as sentences, and
 * ignored. A file that is missing gives the code's own and nothing to say.
 */
export function skyFrom(file: unknown): { stars: SkyStars; ignored: string[] } {
    const stars: SkyStars = { ...SKY_DEFAULTS };
    const ignored: string[] = [];
    if (file === undefined || file === null) return { stars, ignored };
    const plain = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
    if (!plain(file)) return { stars, ignored: ["the file must be an object with a 'stars' block"] };
    for (const key of Object.keys(file)) if (key !== "stars") ignored.push(`'${key}' is not a part of the sky`);
    if (file.stars === undefined) return { stars, ignored };
    if (!plain(file.stars)) return { stars, ignored: [...ignored, "'stars' must be an object"] };
    for (const [key, value] of Object.entries(file.stars)) {
        const limit = Object.hasOwn(SKY_LIMITS, key) ? (SKY_LIMITS as Record<string, SkyLimit | undefined>)[key] : undefined;
        if (!limit) ignored.push(`stars.${key} is not a setting`);
        else if (typeof value !== "number" || !Number.isFinite(value)) ignored.push(`stars.${key} must be a number`);
        else if (value < limit.least || value > limit.most) ignored.push(`stars.${key} must be between ${limit.least} and ${limit.most}`);
        else if (limit.whole && !Number.isInteger(value)) ignored.push(`stars.${key} must be a whole number`);
        else stars[key as SkyKey] = value;
    }
    return { stars, ignored };
}

/** A number as the file holds it: no finer than the step its setting moves by. */
function rounded(key: SkyKey, value: number): number {
    const step = SKY_LIMITS[key].step;
    const places = step >= 1 ? 0 : String(step).split(".")[1].length;
    return Number(value.toFixed(places));
}

/** The text of sky.json for these numbers: what the panel copies, to be saved in the pack's planets folder. */
export function skyText(stars: SkyStars): string {
    return JSON.stringify({ stars: Object.fromEntries(SKY_KEYS.map((key) => [key, rounded(key, stars[key])])) }, null, 4);
}

/**
 * The code's own sky as it was until it was thinned out: all of the dust, many stars that glow, wide glows. It and
 * the skies made from it are kept, number for number, so that an artist can go back to any of them.
 */
const BUSY: Readonly<SkyStars> = Object.freeze({
    seed: SKY_DEFAULTS.seed,
    bright: 1100,
    thinning: 0.92,
    dust: 1,
    brightest: 200,
    faintest: 0.006,
    glow: 0.35,
    glowWidth: 2.6,
    core: 0.42,
    colour: 0.5,
    colourBright: 1,
    twinkle: 0.1,
    twinklePace: 1,
    band: 0.62,
    bandWidth: 5.5,
    knots: 10,
    bandGlow: 0,
});

/**
 * Skies to start from, a click each, from the quietest to the busiest: the range of what the numbers can do. The
 * first is the code's own, and says so. The rest are the skies the panel offered before the code's own was thinned
 * out, each as it was then under a name for what it is now.
 */
export const SKY_PRESETS: readonly { id: string; label: string; hint: string; stars: Readonly<SkyStars> }[] = [
    {
        id: "default",
        label: "Default",
        hint: "The code's own sky, which a pack with no sky.json gets: deep, quiet space with a few clear stars, small glows and a little dust.",
        stars: SKY_DEFAULTS,
    },
    {
        id: "dusty",
        label: "Dusty",
        hint: "The earlier 'Sparse': few bright stars with small glows, but on all of the dust, so the sky is still a field of specks.",
        stars: { ...BUSY, bright: 700, thinning: 1, brightest: 60, glow: 0.3, glowWidth: 2.2, colourBright: 0.9, knots: 0 },
    },
    {
        id: "calm",
        label: "Calm",
        hint: "The earlier 'Calm': the busy sky pulled back, with fewer glowing stars, a dimmer top end, less dust and a quieter twinkle.",
        stars: { ...BUSY, bright: 900, thinning: 1, dust: 0.6, brightest: 110, glow: 0.3, glowWidth: 2.3, colourBright: 0.85, twinkle: 0.07, knots: 6 },
    },
    {
        id: "busy",
        label: "Busy",
        hint: "The code's own sky until it was thinned out (the earlier 'As it is'): dense dust, many stars that glow, and knots of stars.",
        stars: BUSY,
    },
    {
        id: "jewels",
        label: "Jewels",
        hint: "The earlier 'Jewels': many bright stars with wide coloured glows. Sparkly, and a lot for a backdrop.",
        stars: { ...BUSY, bright: 2050, thinning: 0.85, brightest: 250, colourBright: 1 },
    },
];

/** Whether two sets of numbers are the same, to the step each moves by. */
export function sameSky(a: SkyStars, b: SkyStars): boolean {
    return SKY_KEYS.every((key) => rounded(key, a[key]) === rounded(key, b[key]));
}

export const skyTuning = reactive<{
    /** What the pack's sky.json gave, or the code's own: what the panel starts from and goes back to. */
    fromPack: SkyStars;
    /** Set from the panel: the numbers used in place of the pack's. None for the pack's own. A new object each change. */
    set: SkyStars | null;
    /** Said by the stage: how many stars it last made. */
    drawn: number;
}>({ fromPack: SKY_DEFAULTS, set: null, drawn: 0 });

/** The numbers the sky is drawn from now. The same object until they change, so the stage can tell at a glance. */
export function skyNow(): SkyStars {
    return toRaw(skyTuning.set ?? skyTuning.fromPack);
}
