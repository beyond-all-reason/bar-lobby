// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Planning a trip is done in the frame the player clicked in. Two things were made cheaper there, and neither may
// change what a move is: the easing is found in a few steps, and a move's faster-than-light level can be asked for
// alone.

import { describe, expect, it } from "vitest";
import { easingCurve, ftlGone, ftlWindow, prepare } from "@renderer/scene3d/rig";
import type { MoveContext } from "@renderer/scene3d/rig";
import { sceneData } from "./fixture";

/** The easing as it was found before: the curve halved 48 times. */
function halved(handles: [number, number, number, number], x: number): number {
    const [x1, x2] = [Math.min(1, Math.max(0, handles[0])), Math.min(1, Math.max(0, handles[2]))];
    const [y1, y2] = [handles[1], handles[3]];
    const X = (s: number) => 3 * (1 - s) * (1 - s) * s * x1 + 3 * (1 - s) * s * s * x2 + s * s * s;
    const Y = (s: number) => 3 * (1 - s) * (1 - s) * s * y1 + 3 * (1 - s) * s * s * y2 + s * s * s;
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let [lo, hi] = [0, 1];
    for (let i = 0; i < 48; i++) {
        const mid = (lo + hi) / 2;
        if (X(mid) < x) lo = mid;
        else hi = mid;
    }
    return Y((lo + hi) / 2);
}

describe("the easing of a move", () => {
    const shapes: [number, number, number, number][] = [
        [0.2, 0, 0.3, 1],
        [0.3, 0, 0.7, 1],
        [0.42, 0, 0.58, 1],
        // Handles at the ends, where the curve is flat and a plain Newton's step has nothing to divide by.
        [0, 0, 1, 1],
        [0, 0.5, 1, 0.5],
        [0.05, 2, 0.9, -1],
    ];

    it.each(shapes)("is the same curve as halving found, for handles %s, %s, %s, %s", (...handles) => {
        const eased = easingCurve(handles);
        for (let i = 0; i <= 500; i++) expect(eased.at(i / 500)).toBeCloseTo(halved(handles, i / 500), 9);
        for (const x of [1e-12, 1e-6, 1 - 1e-6, 1 - 1e-12]) expect(eased.at(x)).toBeCloseTo(halved(handles, x), 9);
    });

    it("finds the middle of a curve that stands still there, where halving stopped short", () => {
        // With these handles the curve's x is 0.5 + 4 (s - 0.5)^3: level at its middle, so x is 0.5 to the last
        // digit for a whole stretch of s round 0.5. The answer is the middle of that stretch, s = 0.5, where y is 0.5.
        // Halving ended at the stretch's near edge, 0.000003 short.
        const handles: [number, number, number, number] = [1, 0, 0, 1];
        const eased = easingCurve(handles);
        expect(eased.at(0.5)).toBeCloseTo(0.5, 12);
        expect(Math.abs(halved(handles, 0.5) - 0.5)).toBeGreaterThan(1e-6);
        for (let i = 0; i <= 500; i++) expect(eased.at(i / 500)).toBeCloseTo(halved(handles, i / 500), 4);
    });
});

describe("a move's faster-than-light level asked for alone", () => {
    const data = sceneData("curves");
    const trip = prepare(data, { shot: "landing", body: "alpha", site: "a1" }, { shot: "overview", body: "beta", site: "b1" });
    const within = prepare(data, { shot: "landing", body: "alpha", site: "a1" }, { shot: "overview", body: "alpha", site: "a1" });

    it("gives the same window and the same end as sampling the whole camera does", () => {
        for (const move of [trip, within]) {
            const whole: MoveContext = { ...move, path: { duration: move.path.duration, at: (t) => move.path.at(t) } };
            expect(ftlWindow(move)).toEqual(ftlWindow(whole));
            expect(ftlGone(move)).toEqual(ftlGone(whole));
        }
        expect(ftlWindow(trip)).not.toBeNull();
        expect(ftlWindow(within)).toBeNull();
    });
});
