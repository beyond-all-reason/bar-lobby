// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";
import { prepare, solidsOf, summariseMove, traceMove } from "@renderer/scene3d/rig";
import type { PoseRef, Shot } from "@renderer/scene3d/rig";
import { sceneData } from "./fixture";

const N = 120;
const trip: [PoseRef, PoseRef] = [
    { shot: "landing", body: "alpha", site: "a1" },
    { shot: "overview", body: "beta", site: "b1" },
];
const onOneBody: [PoseRef, PoseRef] = [
    { shot: "overview", body: "alpha", site: "a1" },
    { shot: "drop", body: "alpha", site: "a2" },
];

/** A move planned in the fixture's world, traced against all its bodies, and summed up. */
function traced(style: string, [from, to]: [PoseRef, PoseRef], n = N) {
    const data = sceneData(style);
    const ctx = prepare(data, from, to);
    const trace = traceMove(ctx, n, solidsOf(data.world));
    return { data, ctx, trace, summary: summariseMove(ctx, trace) };
}

/** How far a shot's camera is from its body's centre, in radii: a shot is written in radii about that centre. */
const shotDistance = (shot: Shot) => Math.hypot(...shot.position);

describe.each(["curves", "flyto"])("trace of a move in the %s style", (style) => {
    it.each([
        ["a trip between two bodies", trip],
        ["a move on one body", onOneBody],
    ])("gives n + 1 values in every column for %s", (_, refs) => {
        const { trace } = traced(style, refs);

        expect(trace.n).toBe(N);
        expect(trace.t).toHaveLength(N + 1);
        for (const [name, column] of Object.entries(trace.ch)) expect(column, name).toHaveLength(N + 1);
        for (const [name, column] of Object.entries(trace.progress)) if (column) expect(column, name).toHaveLength(N + 1);
        // No column holds a number that could not be drawn.
        for (const [name, column] of Object.entries(trace.ch)) expect(column.every(Number.isFinite), name).toBe(true);
    });

    it.each([
        ["a trip between two bodies", trip],
        ["a move on one body", onOneBody],
    ])("runs for the move's duration, never at a negative speed, for %s", (_, refs) => {
        const { ctx, trace, summary } = traced(style, refs);

        expect(summary.duration).toBe(ctx.duration);
        expect(trace.duration).toBe(ctx.duration);
        expect(trace.t[0]).toBe(0);
        expect(trace.t[N]).toBeCloseTo(ctx.duration, 6);
        expect(Math.min(...trace.ch.speed)).toBeGreaterThanOrEqual(0);
        expect(summary.peakSpeed).toBe(Math.max(...trace.ch.speed));
    });

    it("starts and ends a trip at the two shots' distances, out of faster-than-light at both ends", () => {
        const { data, ctx, trace, summary } = traced(style, trip);
        const shots = data.shots.shots;

        expect(summary.navigation).toBe("travel");
        expect(trace.ch.distFrom[0]).toBeCloseTo(shotDistance(shots.landing), 6);
        expect(trace.ch.distTo[N]).toBeCloseTo(shotDistance(shots.overview), 6);
        expect(trace.ch.ftl[0]).toBe(0);
        expect(trace.ch.ftl[N]).toBe(0);
        // In between it is fully on, and the camera is thousands of radii from both planets.
        expect(Math.max(...trace.ch.ftl)).toBeGreaterThan(0.99);
        expect(Math.max(...trace.ch.distFrom)).toBeGreaterThan(1000);
        // The straight line from the first camera position to the last.
        expect(summary.distance).toBeCloseTo(Math.hypot(...ctx.a.pos.map((v, i) => v - ctx.b.pos[i])), 6);
        expect(trace.progress.pos?.[0]).toBe(0);
        expect(trace.progress.pos?.[N]).toBeCloseTo(1, 9);
    });

    it("starts and ends a move on one body at the two shots' distances, with no faster-than-light", () => {
        const { data, trace, summary } = traced(style, onOneBody);
        const shots = data.shots.shots;

        expect(summary.navigation).toBe("site");
        expect(trace.ch.distFrom[0]).toBeCloseTo(shotDistance(shots.overview), 6);
        expect(trace.ch.distFrom[N]).toBeCloseTo(shotDistance(shots.drop), 6);
        // Both ends are the same body, so the two distances are one.
        expect(trace.ch.distTo).toEqual(trace.ch.distFrom);
        expect(trace.ch.ftl[0]).toBe(0);
        expect(trace.ch.ftl[N]).toBe(0);
    });

    it("finds the closest approach among the world's solid bodies", () => {
        const { trace, summary } = traced(style, onOneBody);

        // The move ends on the drop shot, 1.3 radii from the centre of Alpha, and never comes lower than its clearance allows.
        expect(summary.closestBody).toBe("alpha");
        expect(summary.minClearance).toBe(Math.min(...trace.ch.clearance));
        expect(summary.minClearance).toBeGreaterThan(0);
        expect(summary.minClearance).toBeLessThanOrEqual(0.3 + 1e-6);
        // The nebula is backdrop: nothing is measured to it.
        expect(trace.solids.map((body) => body.id)).toEqual(["alpha", "beta", "gamma"]);
    });
});

describe("trace of a move", () => {
    it("takes 240 samples, and measures clearance to the bodies at the two ends, unless told otherwise", () => {
        const ctx = prepare(sceneData(), ...trip);
        const trace = traceMove(ctx);

        expect(trace.n).toBe(240);
        expect(trace.ch.speed).toHaveLength(241);
        expect(trace.solids.map((body) => body.id)).toEqual(["alpha", "beta"]);
        expect(summariseMove(ctx, trace).closestBody).toMatch(/^(alpha|beta)$/);
    });

    it("says when a move was re-aimed in flight", () => {
        const data = sceneData();
        const first = prepare(data, ...trip);
        const flying = first.path.at(first.duration / 4);
        const again = prepare(data, trip[0], { shot: "overview", body: "gamma" }, undefined, flying, first.turns);
        const trace = traceMove(again, N);
        const summary = summariseMove(again, trace);

        expect(summary.reaimed).toBe(true);
        expect(summariseMove(first, traceMove(first, N)).reaimed).toBe(false);
        // It is traced from where the camera was, not from the shot it first left.
        expect(trace.ch.x[0]).toBeCloseTo(flying.pos[0], 6);
        expect(trace.ch.y[0]).toBeCloseTo(flying.pos[1], 6);
        expect(trace.ch.z[0]).toBeCloseTo(flying.pos[2], 6);
        expect(summary.distance).toBeCloseTo(Math.hypot(...flying.pos.map((v, i) => v - again.b.pos[i])), 6);
        expect(trace.ch.distTo[N]).toBeCloseTo(3, 6);
    });
});
