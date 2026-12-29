// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// What can be checked of the sky without a GPU: how many stars the law makes, and the sums that share a star's light
// among pixels. How they look drawn can only be seen on screen.

import { describe, expect, it } from "vitest";
import { STARS, bellBelow, makeStars, pixelShare, starsByLaw } from "@renderer/scene3d/stage/stars";
import type { StarLook } from "@renderer/scene3d/stage/stars";

/**
 * The code's own look with all of its dust drawn. The code's own sky leaves most of the dust out; how stars are made
 * is checked on the whole of what the law gives.
 */
const WHOLE: StarLook = { ...STARS, dust: 1 };
const field = makeStars(WHOLE);
const light = (stars: ReturnType<typeof makeStars>, i: number) => stars.lights[i * 2];
/** Whether two lists of numbers are the same, number for number. */
function same(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
}
/** How many stars have more light than this. They are listed brightest first, so it is where the list drops to it. */
function brighterThan(stars: ReturnType<typeof makeStars>, level: number): number {
    let [low, high] = [0, stars.count];
    while (low < high) {
        const middle = (low + high) >> 1;
        if (light(stars, middle) > level) low = middle + 1;
        else high = middle;
    }
    return low;
}

describe("the stars", () => {
    it("makes as many as the law gives, each with a direction, a colour, a light and a number of its own", () => {
        // With every bit of dust drawn, the stars made are all the law gives: about 63,000 with the code's numbers.
        expect(field.count).toBe(starsByLaw(WHOLE));
        expect(field.count).toBeGreaterThan(55000);
        expect(field.count).toBeLessThan(72000);
        expect(field.directions).toHaveLength(field.count * 3);
        expect(field.colors).toHaveLength(field.count * 3);
        expect(field.lights).toHaveLength(field.count * 2);
        // Never more than the most allowed, however deep the faintest is set; and none at all with no bright stars.
        expect(makeStars({ ...WHOLE, most: 300 }).count).toBe(300);
        expect(starsByLaw({ ...WHOLE, faintest: 0.0001 })).toBe(STARS.most);
        expect(makeStars({ ...WHOLE, bright: 0 }).directions).toHaveLength(0);
    });

    it("makes the same sky every time, and another sky from another seed", () => {
        const again = makeStars(WHOLE);
        expect(same(again.directions, field.directions)).toBe(true);
        expect(same(again.colors, field.colors)).toBe(true);
        expect(same(again.lights, field.lights)).toBe(true);
        const other = makeStars({ ...WHOLE, seed: STARS.seed + 1 });
        expect(same(other.directions, field.directions)).toBe(false);
    });

    it("thins the stars out as they brighten by the law asked for", () => {
        // Of the stars brighter than some light, the share ten times brighter still is one in ten to the power of the thinning.
        for (const level of [0.02, 0.1, 0.5]) {
            const share = brighterThan(field, level * 10) / brighterThan(field, level);
            expect(share).toBeGreaterThan(Math.pow(10, -STARS.thinning) * 0.8);
            expect(share).toBeLessThan(Math.pow(10, -STARS.thinning) * 1.25);
        }
        // Thinning faster leaves as many stars at full white, fewer far above it, and more dust below.
        const steep = makeStars({ ...WHOLE, thinning: STARS.thinning + 0.4 });
        expect(Math.abs(brighterThan(steep, 1) - STARS.bright)).toBeLessThanOrEqual(2);
        expect(brighterThan(steep, 10)).toBeLessThan(brighterThan(field, 10) / 2);
        expect(steep.count).toBeGreaterThan(field.count * 2);
    });
});

describe("how a star's light is shared among pixels", () => {
    it("fits the bell curve closely", () => {
        expect(bellBelow(0)).toBe(0.5);
        expect(bellBelow(-9)).toBeCloseTo(0, 6);
        expect(bellBelow(9)).toBeCloseTo(1, 6);
        // Half of one plus the error function, at a few points.
        expect(bellBelow(0.5)).toBeCloseTo(0.76025, 3);
        expect(bellBelow(1)).toBeCloseTo(0.92135, 3);
        expect(bellBelow(-1)).toBeCloseTo(0.07865, 3);
    });

    it("loses and gains no light as a star crosses the pixel grid", () => {
        // Wherever between two pixels the star sits, the shares of the pixels along a line add up to the whole.
        for (const core of [0.3, STARS.core, 0.8]) {
            for (let step = 0; step <= 10; step++) {
                let sum = 0;
                for (let pixel = -8; pixel <= 8; pixel++) sum += pixelShare(pixel + step / 10, { ...STARS, core });
                expect(sum).toBeCloseTo(1, 5);
            }
        }
    });
});
