// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// A planned move sampled into columns of numbers, and its headline numbers: what the development charts of a move
// are drawn from. Pure functions of the move, as the rest of the rig is.

import type { CameraState, MoveContext, Navigation, PoseRef, Solid, Vec3 } from "./types";
import { add, angleBetween, cross, dist, dot, norm, scale, sub } from "./vec";

const RAD = Math.PI / 180;

/** What is measured at every sample of a move. */
const CHANNELS = [
    "x",
    "y",
    "z",
    "tx",
    "ty",
    "tz",
    "fov",
    "roll",
    "hx",
    "hy",
    "yaw",
    "pitch",
    "turnRate",
    "turnRateNear",
    "rollRate",
    "speed",
    "accel",
    "push",
    "sideways",
    "shake",
    "ftl",
    "clearance",
    "distFrom",
    "distTo",
    "planetDrift",
    "planetGrowth",
    "targetOff",
] as const;
export type TraceChannel = (typeof CHANNELS)[number];

/** The channels whose way from their first value to their last is followed. */
const ARRIVING = ["x", "y", "z", "tx", "ty", "tz", "fov", "roll", "hx", "hy"] as const;
/** Those, with `pos` (the straight-line gap to the end point closed) and `look` (the turning done). */
export type ProgressChannel = (typeof ARRIVING)[number] | "pos" | "look";

export interface Trace {
    /** Number of intervals; every column has n + 1 values. */
    n: number;
    duration: number;
    /** Seconds into the move at each sample. */
    t: number[];
    /**
     * Positions are in world units and angles in degrees; rates are per second. `fov` and `roll` are as drawn, with
     * the lens kick and the lean in them. `clearance`, `distFrom` and `distTo` are in the radii of the body measured to.
     */
    ch: Record<TraceChannel, number[]>;
    /** 0..1 from start value to end value; null when the channel does not change. */
    progress: Record<ProgressChannel, number[] | null>;
    /** The bodies `clearance` was measured to. */
    solids: Solid[];
}

export interface Summary {
    style: string;
    navigation: Navigation;
    from: PoseRef;
    to: PoseRef;
    /** True if the move was planned from a camera already in flight. */
    reaimed: boolean;
    duration: number;
    /** Straight-line distance between where the camera started and where it ends. */
    distance: number;
    peakSpeed: number;
    /** Fastest the view turns, degrees per second. */
    peakTurnRate: number;
    /** Fastest an end planet slides across the screen while it is visibly a disc, in screen heights per second. */
    peakPlanetDrift: number;
    /** Fastest an end planet grows or shrinks on screen while it is visibly a disc, in doublings per second. */
    peakPlanetGrowth: number;
    peakShake: number;
    /** Closest the camera comes to any surface, in that body's radii, and which body. */
    minClearance: number;
    closestBody: string;
    /** Share of the move at which each channel has arrived; null when it does not change. */
    arrivals: Record<ProgressChannel, number | null>;
}

/** The channels read straight off the camera: which of its vectors, and which number of it. */
const AXES: [TraceChannel, "pos" | "target" | "hero", number][] = [
    ["x", "pos", 0],
    ["y", "pos", 1],
    ["z", "pos", 2],
    ["tx", "target", 0],
    ["ty", "target", 1],
    ["tz", "target", 2],
    ["hx", "hero", 0],
    ["hy", "hero", 1],
];

/** The view is judged at the client's 16:9. */
const ASPECT = 16 / 9;
/** A planet counts as visible once its disc is this share of the screen height across. */
const VISIBLE_SIZE = 0.03;
/** A move counts as on its way in once it is within this many radii of the destination's centre. */
const APPROACH = 60;
/** Close to a planet, where it fills the view: within this many radii of the body at either end. */
const NEAR = 40;

interface Seen {
    /** Centre on screen: -1..1 across and up, 0 at the middle. */
    x: number;
    y: number;
    /** Diameter as a share of the screen height. */
    size: number;
}

/** Where a body appears on screen, or null if it is behind the camera, off screen, or too small to read as a disc. Shake is ignored. */
function onScreen(s: CameraState, centre: Vec3, radius: number): Seen | null {
    const forward = norm(sub(s.target, s.pos));
    const side = cross(forward, [0, 1, 0]);
    if (Math.hypot(...side) < 1e-9) return null;
    const right0 = norm(side);
    const up0 = cross(right0, forward);
    const c = Math.cos(s.roll * RAD);
    const r = Math.sin(s.roll * RAD);
    const right = add(scale(right0, c), scale(up0, r));
    const up = add(scale(right0, -r), scale(up0, c));
    const to = sub(centre, s.pos);
    const depth = dot(to, forward);
    if (depth <= radius) return null;
    const half = Math.tan((s.fov * RAD) / 2) * depth;
    const size = radius / half;
    const x = dot(to, right) / (half * ASPECT) + s.hero[0];
    const y = dot(to, up) / half + s.hero[1];
    if (size < VISIBLE_SIZE || Math.abs(x) > 1 + size / ASPECT || Math.abs(y) > 1 + size) return null;
    return { x, y, size };
}

/** The bodies at the two ends of a move: what clearance is measured to when the world's bodies are not given. */
function endSolids(ctx: MoveContext): Solid[] {
    const ends = ctx.a.body === ctx.b.body ? [ctx.a] : [ctx.a, ctx.b];
    return ends.map((pose) => ({ id: pose.body, position: pose.centre, radius: pose.radius }));
}

/**
 * Sample a whole move into columns for charts. `solids` is what the camera's clearance is measured to: give the
 * world's (solidsOf), or it is measured to the bodies at the two ends of the move only.
 */
export function traceMove(ctx: MoveContext, n = 240, solids: Solid[] = endSolids(ctx)): Trace {
    const t: number[] = [];
    const ch = Object.fromEntries(CHANNELS.map((name) => [name, [] as number[]])) as Record<TraceChannel, number[]>;
    const velocities: Vec3[] = [];
    const dt = ctx.duration / n;
    let yawOffset = 0;
    let lastYaw: number | null = null;
    let lastLook: Vec3 | null = null;
    let lastRoll = 0;
    let lastSeen: (Seen | null)[] = [null, null];
    const ends = ctx.a.body === ctx.b.body ? [ctx.a] : [ctx.a, ctx.b];
    for (let i = 0; i <= n; i++) {
        const s = ctx.path.at((i / n) * ctx.duration);
        t.push(s.t);
        for (const [name, key, index] of AXES) ch[name].push(s[key][index]);
        ch.fov.push(s.fov + s.kick);
        ch.roll.push(s.roll + s.lean);
        ch.speed.push(s.speed);
        velocities.push(s.vel);
        ch.shake.push(ctx.style.shake.degrees * s.shakeLevel);
        ch.ftl.push(s.ftl);
        const look = norm(sub(s.target, s.pos));
        let yaw = Math.atan2(look[0], -look[2]) / RAD;
        if (lastYaw !== null) {
            // Keep yaw continuous across the +/-180 seam.
            if (yaw + yawOffset - lastYaw > 180) yawOffset -= 360;
            else if (yaw + yawOffset - lastYaw < -180) yawOffset += 360;
        }
        yaw += yawOffset;
        lastYaw = yaw;
        ch.yaw.push(yaw);
        ch.pitch.push(Math.asin(Math.max(-1, Math.min(1, look[1]))) / RAD);
        const turnRate = lastLook ? angleBetween(lastLook, look) / RAD / dt : 0;
        ch.turnRate.push(turnRate);
        // The same, counted only while the camera is close to the body at either end.
        ch.turnRateNear.push(Math.min(dist(s.pos, ctx.a.centre) / ctx.a.radius, dist(s.pos, ctx.b.centre) / ctx.b.radius) < NEAR ? turnRate : 0);
        lastLook = look;
        ch.rollRate.push(i === 0 ? 0 : Math.abs(s.roll + s.lean - lastRoll) / dt);
        lastRoll = s.roll + s.lean;
        // How the end planets move on screen, counted only while each is visibly a disc in two samples running.
        let drift = 0;
        let growth = 0;
        const seen = ends.map((pose) => onScreen(s, pose.centre, pose.radius));
        seen.forEach((now, k) => {
            const before = lastSeen[k];
            if (!now || !before) return;
            drift = Math.max(drift, Math.hypot((now.x - before.x) * ASPECT, now.y - before.y) / 2 / dt);
            growth = Math.max(growth, Math.abs(Math.log2(now.size / before.size)) / dt);
        });
        lastSeen = seen;
        ch.planetDrift.push(drift);
        ch.planetGrowth.push(growth);
        let clearance = Infinity;
        for (const body of solids) clearance = Math.min(clearance, (dist(s.pos, body.position) - body.radius) / body.radius);
        ch.clearance.push(clearance);
        // Distance from each end's body centre, in that body's radii: the two close-up views of a move.
        ch.distFrom.push(dist(s.pos, ctx.a.centre) / ctx.a.radius);
        ch.distTo.push(dist(s.pos, ctx.b.centre) / ctx.b.radius);
        // On the way in (the second half of a move to another place, close to the destination): how far the thing the
        // move ends up looking at is from where the camera is pointing, in degrees. Further out it is a dot or behind
        // the camera, and reads 0. A change of shot at one place has no way in, and reads 0 throughout.
        const closeIn = ctx.navigation !== "view" && i >= n / 2 && dist(s.pos, ctx.b.centre) < APPROACH * ctx.b.radius;
        ch.targetOff.push(closeIn ? angleBetween(look, norm(sub(ctx.b.target, s.pos))) / RAD : 0);
    }
    // The first sample has nothing before it to measure a rate from, so it takes the second's.
    ch.turnRate[0] = ch.turnRate[1] ?? 0;
    ch.rollRate[0] = ch.rollRate[1] ?? 0;
    for (let i = 0; i <= n; i++) {
        const lo = Math.max(0, i - 1);
        const hi = Math.min(n, i + 1);
        ch.accel.push((ch.speed[hi] - ch.speed[lo]) / ((hi - lo) * dt));
        // The push it would take to move a real body this way, split into along its motion (speeding up is
        // positive, braking negative) and across it (bending the path).
        const change = scale(sub(velocities[hi], velocities[lo]), 1 / ((hi - lo) * dt));
        const forward = ch.speed[i] > 1e-6 ? scale(velocities[i], 1 / ch.speed[i]) : norm(change);
        const along = dot(change, forward);
        ch.push.push(along);
        ch.sideways.push(Math.hypot(...sub(change, scale(forward, along))));
    }

    // Each channel's way from its first value to its last.
    const arriving = (name: (typeof ARRIVING)[number]): number[] | null => {
        const first = ch[name][0];
        const span = ch[name][n] - first;
        return Math.abs(span) < 1e-9 ? null : ch[name].map((v) => (v - first) / span);
    };
    // Position: how much of the straight-line gap to the end point has been closed.
    const at = (i: number): Vec3 => [ch.x[i], ch.y[i], ch.z[i]];
    const gap = dist(at(0), at(n));
    // View: how much of all the turning in the move has been done. (Start and end can face the same way with a lot
    // of turning between.)
    let turned = 0;
    const turnedBy = ch.turnRate.map((rate, i) => (turned += i === 0 ? 0 : rate * dt));
    const progress = {
        ...(Object.fromEntries(ARRIVING.map((name) => [name, arriving(name)])) as Record<(typeof ARRIVING)[number], number[] | null>),
        pos: gap < 1e-9 ? null : t.map((_, i) => 1 - dist(at(i), at(n)) / gap),
        look: turned < 1e-3 ? null : turnedBy.map((angle) => angle / turned),
    };
    return { n, duration: ctx.duration, t, ch, progress, solids };
}

/** Share of the move (0..1) after which a channel stays within (1 - fraction) of its end. Null if it does not change. */
function arrival(trace: Trace, channel: ProgressChannel, fraction = 0.95): number | null {
    const series = trace.progress[channel];
    if (!series) return null;
    let last = -1;
    for (let i = 0; i <= trace.n; i++) if (Math.abs(1 - series[i]) > 1 - fraction + 1e-9) last = i;
    return Math.min(1, (last + 1) / trace.n);
}

/** Headline numbers for a traced move. */
export function summariseMove(ctx: MoveContext, trace: Trace): Summary {
    const peak = (values: number[]) => values.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
    const channels = Object.keys(trace.progress) as ProgressChannel[];
    const arrivals = Object.fromEntries(channels.map((name) => [name, arrival(trace, name)])) as Record<ProgressChannel, number | null>;
    // Which body the camera came closest to, at the moment it was closest.
    const minClearance = Math.min(...trace.ch.clearance);
    const index = trace.ch.clearance.indexOf(minClearance);
    const where: Vec3 = [trace.ch.x[index], trace.ch.y[index], trace.ch.z[index]];
    let closestBody = "";
    let best = Infinity;
    for (const body of trace.solids) {
        const clearance = (dist(where, body.position) - body.radius) / body.radius;
        if (clearance < best) {
            best = clearance;
            closestBody = body.id;
        }
    }
    return {
        style: ctx.style.id,
        navigation: ctx.navigation,
        from: ctx.from,
        to: ctx.to,
        reaimed: ctx.reaimed,
        duration: ctx.duration,
        distance: dist(ctx.start.pos, ctx.b.pos),
        peakSpeed: peak(trace.ch.speed),
        peakTurnRate: peak(trace.ch.turnRate),
        peakPlanetDrift: peak(trace.ch.planetDrift),
        peakPlanetGrowth: peak(trace.ch.planetGrowth),
        peakShake: peak(trace.ch.shake),
        minClearance,
        closestBody,
        arrivals,
    };
}
