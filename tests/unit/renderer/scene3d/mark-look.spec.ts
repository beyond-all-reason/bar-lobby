// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The look of a site's mark is the theme's, and a theme is text from the pack: each part of it is checked before
// the scene takes it, and what does not pass is left at what the code has.

import { describe, expect, it } from "vitest";
import { MARK_LIMITS, MARK_LOOK, markColour, markLook } from "@renderer/scene3d/markLook";

describe("the look of a site's mark", () => {
    it("takes sizes as plain numbers, widths in pixels and times in seconds or milliseconds", () => {
        const look = markLook({ size: "0.2", haloSize: ".35", sizeMin: "40px", sizeMax: "300px", edgeWidth: "2.5px", haloWidth: "1px", drawIn: "450ms", fadeOut: "0.15s" });
        expect(look).toMatchObject({ size: 0.2, haloSize: 0.35, sizeMin: 40, sizeMax: 300, edgeWidth: 2.5, haloWidth: 1 });
        expect(look.drawIn).toBeCloseTo(0.45, 9);
        expect(look.fadeOut).toBeCloseTo(0.15, 9);
    });

    it("leaves at the code's own whatever is not a plain number with the unit it has to have", () => {
        const odd = ["", "big", "58px", "1e3", "-0.1", "0.1; x", "calc(0.1 * 2)", "0.1 0.2", "0x10", "NaN", "Infinity", "url(x)", "0.1\n0.2"];
        for (const text of odd) expect(markLook({ size: text }).size, JSON.stringify(text)).toBe(MARK_LOOK.size);
        for (const text of ["3", "3em", "3 px", "px", "-3px", "3px;", "calc(3px)", "var(--x)"]) expect(markLook({ edgeWidth: text }).edgeWidth, text).toBe(MARK_LOOK.edgeWidth);
        for (const text of ["600", "600 ms", "-1s", "1m", "fast"]) expect(markLook({ drawIn: text }).drawIn, text).toBe(MARK_LOOK.drawIn);
        // And what is not text at all.
        expect(markLook({ size: 0.3 as unknown as string, edge: { r: 1 } as unknown as string })).toEqual(MARK_LOOK);
    });

    it("keeps every number within its limits", () => {
        const least = markLook({ size: "0", haloSize: "0", sizeMin: "0px", sizeMax: "0px", edgeWidth: "0px", haloWidth: "0px", drawIn: "0s", fadeOut: "0s" });
        const most = markLook({ size: "9", haloSize: "9", sizeMin: "99999px", sizeMax: "99999px", edgeWidth: "999px", haloWidth: "999px", drawIn: "999s", fadeOut: "999s" });
        for (const part of ["size", "haloSize", "sizeMin", "edgeWidth", "haloWidth", "drawIn", "fadeOut"] as const) {
            expect(least[part], part).toBe(MARK_LIMITS[part][0]);
            expect(most[part], part).toBe(MARK_LIMITS[part][1]);
        }
        // The most is never under the least.
        expect(markLook({ sizeMin: "200px", sizeMax: "50px" })).toMatchObject({ sizeMin: 200, sizeMax: 200 });
    });

    it("takes a colour only in the exact forms a browser writes a worked-out colour in, or as #rrggbb", () => {
        const otherwise = MARK_LOOK.edge;
        expect(markColour("rgb(255, 0, 51)", otherwise)).toEqual([1, 0, 0.2, 1]);
        expect(markColour("rgba(0, 0, 0, 0.25)", otherwise)).toEqual([0, 0, 0, 0.25]);
        expect(markColour("color(srgb 0.3 0 0.7)", otherwise)).toEqual([0.3, 0, 0.7, 1]);
        expect(markColour("color(srgb 0.3 0 0.7 / 0.5)", otherwise)).toEqual([0.3, 0, 0.7, 0.5]);
        // As a browser writes a mixed colour: six significant digits, so small channels run long, and tiny ones
        // take an exponent.
        expect(markColour("color(srgb 1 0.0313725 0)", otherwise)).toEqual([1, 0.0313725, 0, 1]);
        expect(markColour("color(srgb 0.5 1e-7 0 / 0.0627451)", otherwise)).toEqual([0.5, 1e-7, 0, 0.0627451]);
        expect(markColour("rgba(0, 0, 0, 0.0627451)", otherwise)).toEqual([0, 0, 0, 0.0627451]);
        expect(markColour(" #FF0033 ", otherwise)).toEqual([1, 0, 0.2, 1]);

        const refused = [
            "",
            "red",
            "#f03",
            "#ff0033ff",
            "rgb(256, 0, 0)",
            "rgb(255,0,0)",
            "rgb(255, 0, 0, 2)",
            "rgb(1, 2)",
            "rgb(1, 2, 3); x",
            "rgb(1, 2, 3)) + vec3(1.0",
            "hsl(10, 50%, 50%)",
            "color(display-p3 1 0 0)",
            "color(srgb 2 0 0)",
            "var(--accent-primary)",
            "url(javascript:1)",
        ];
        for (const text of refused) expect(markColour(text, otherwise), JSON.stringify(text)).toBe(otherwise);
        for (const value of [null, undefined, 0xff0033, ["#ff0033"], { r: 1 }]) expect(markColour(value, otherwise)).toBe(otherwise);
    });
});
