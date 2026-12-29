// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The first of the two planners: a camera on an arm from the planet it looks at. A move swings the arm, changes
// its length and slides its pivot from one planet to the next; between planets it pulls back and comes in along
// one zoom-and-pan curve (van Wijk and Nuij, 2003). Speed grows with distance, the arm swings only near a planet,
// and the whole move starts and stops on a minimum-jerk curve. Faster-than-light is on only while the camera is
// lined up out in open space, between the swing out and the swing in. Shake, lens kick and lean are read off the
// motion itself.

import { noise } from "./noise";
import type { CameraMotion, CameraPath, CameraRest, CameraState, Solid, Style, Vec2, Vec3 } from "./types";
import { add, sub, scale, cross, dot, len, dist, norm, mix, angleBetween, globeSlerp, slerp, smoothstep } from "./vec";
const RAD = Math.PI / 180;
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => add(a, scale(sub(b, a), t));
const blend = (a: number, b: number, t: number): number => (t >= 1 ? b : mix(a, b, t));
// Minimum-jerk ease from 0 to 1.
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (10 + x * (-15 + 6 * x)));
// Extra progress for a move that starts already moving at rate 1: full at the start, gone by the end.
const headStart = (x: number) => (x >= 1 ? 0 : x * (1 + x * x * (-6 + x * (8 - 3 * x))));
// Share of the pull-back the camera carries forward along its route as it sets off on a crossing.
const RUN_ON = 0.35;
// The most a move's progress may start at, as a multiple of its average rate.
const HEAD_START = 2.5;
// The centre of the body a point is on or near (within three radii), or the point itself.
function pivotOf(point: Vec3, world: Solid[]): Vec3 {
    for (const body of world) if (dist(point, body.position) < 3 * body.radius) return body.position;
    return point;
}
/** Whether this style crosses backwards to that place, looking back at where it leaves: when the place is behind the camera. */
export function fliesBackwards(from: Pick<CameraMotion, "pos" | "target">, towards: Vec3, world: Solid[], style: Style): boolean {
    if (!style.backwards) return false;
    const pivot = pivotOf(from.target, world);
    const course = sub(towards, pivot);
    return len(course) > 1e-9 && dot(sub(from.pos, pivot), course) > 0;
}
// The zoom-and-pan curve between two pivots `span` apart, from arm length w0 to w1, pulled back by `arc`. Gives
// its length to the eye and, at a fraction e along, how far the pivot has slid and how long the arm is.
function zoomPath(
    span: number,
    w0: number,
    w1: number,
    arc: number
): {
    size: number;
    at: (e: number) => [number, number];
} {
    if (span < 1e-9 * Math.max(w0, w1)) return { size: Math.abs(Math.log(w1 / w0)), at: (e) => [e, w0 * Math.pow(w1 / w0, e)] };
    const a2 = arc * arc;
    const b0 = (w1 * w1 - w0 * w0 + a2 * a2 * span * span) / (2 * w0 * a2 * span);
    const b1 = (w1 * w1 - w0 * w0 - a2 * a2 * span * span) / (2 * w1 * a2 * span);
    const r0 = -Math.asinh(b0);
    const length = -Math.asinh(b1) - r0;
    return {
        size: length,
        at: (e) => {
            if (e >= 1) return [1, w1];
            const s = e * length;
            return [(w0 * Math.sinh(s)) / (a2 * span * Math.cosh(s + r0)), (w0 * Math.cosh(r0)) / Math.cosh(s + r0)];
        },
    };
}
/**
 * Plan a move from what the camera is doing now to rest on a shot, keeping clear of `world`. `slower` is how many
 * times longer than the style would make it a move round one planet is to take; a crossing takes no notice of it.
 */
export function planMove(from: CameraMotion, to: CameraRest, world: Solid[], style: Style, slower = 1): CameraPath {
    // Each end as an arm: pivot, length, direction, and the look point relative to the pivot.
    const pivot0 = pivotOf(from.target, world);
    const pivot1 = pivotOf(to.target, world);
    const arm0 = sub(from.pos, pivot0);
    const arm1 = sub(to.pos, pivot1);
    const dir0 = norm(arm0);
    const dir1 = norm(arm1);
    const look0 = sub(from.target, pivot0);
    const look1 = sub(to.target, pivot1);
    const zoom = zoomPath(dist(pivot0, pivot1), Math.max(1e-6, len(arm0)), Math.max(1e-6, len(arm1)), style.arc);
    // How the swing is spread along the path: it happens while the arm is short and pauses while it is long.
    const STEPS = 400;
    let furthest = 0;
    for (let i = 1; i <= STEPS; i++) if (zoom.at(i / STEPS)[1] > zoom.at(furthest / STEPS)[1]) furthest = i;
    const furthestReach = zoom.at(furthest / STEPS)[1];
    const layOutSwing = (withinOut: number, withinIn: number) => {
        const turned = [0];
        for (let i = 1; i <= STEPS; i++) {
            const reach = zoom.at((i - 0.5) / STEPS)[1];
            const within = i <= furthest ? withinOut : withinIn;
            turned.push(turned[i - 1] + Math.max(0, 1 - (reach / (3 * within)) ** 2) ** 2 / (1 + (reach / within) ** 2) + 1e-9);
        }
        return (e: number) => {
            const x = Math.min(STEPS, e * STEPS);
            const i = Math.min(STEPS - 1, Math.max(0, Math.floor(x)));
            return (turned[i] + (turned[i + 1] - turned[i]) * (x - i)) / turned[STEPS];
        };
    };
    const swung = layOutSwing(style.swingWithin, style.swingWithin);
    // A crossing goes out from one planet and in to another, its swing split into an out and an in half. A camera
    // already far out (re-aimed mid-flight) has no swing out to make.
    const crossing = furthest > 0 && furthest < STEPS && dist(pivot0, pivot1) > 1e-9 && len(arm0) < 3 * style.swingWithin && len(arm1) < 3 * style.swingWithin;
    const kMiddle = swung(furthest / STEPS);
    const kFar = crossing ? 0.5 : kMiddle;
    // Never nearer a surface than the style's clearance, unless an end of the move is nearer.
    const floors = world.map((body) => ({ centre: body.position, floor: Math.min((1 + style.clearance) * body.radius, dist(from.pos, body.position), dist(to.pos, body.position)) }));
    const keepClear = (pos: Vec3): Vec3 => {
        for (const { centre, floor } of floors) {
            const off = sub(pos, centre);
            const d = len(off);
            if (d < floor) pos = add(centre, scale(d > 1e-9 ? scale(off, 1 / d) : ([0, 1, 0] as Vec3), floor));
        }
        return pos;
    };
    // Where the arm points at the far point of a crossing. Facing the way it travels, the camera sits behind its
    // pivot and a little above the route, far enough back to clear the planet it leaves; it comes in along the
    // route itself (`dirIn`), so the planet ahead stays centred.
    const [reach0, reach1] = [Math.max(1e-6, len(arm0)), Math.max(1e-6, len(arm1))];
    const route = dist(pivot0, pivot1) > 1e-9 ? norm(sub(pivot1, pivot0)) : null;
    const facing = Math.min(1, Math.max(0, style.faceTravel));
    let dirFar = globeSlerp(dir0, dir1, kMiddle);
    let dirIn = dirFar;
    let standOff = 0;
    let over: Vec3 = [0, 1, 0];
    if (route && style.faceTravel > 0 && furthest > 0 && furthest < STEPS) {
        const above = cross(cross(route, [0, 1, 0]), route);
        over = len(above) > 1e-6 ? norm(above) : ([1, 0, 0] as Vec3);
        const floorAt = (pivot: Vec3) => floors.find((f) => dist(f.centre, pivot) < 1e-9)?.floor ?? 0;
        const tilt = 15 * RAD;
        standOff = Math.max(reach0, reach1, (1.03 * Math.max(floorAt(pivot0), floorAt(pivot1))) / Math.sin(tilt)) * facing * (1 - 1 / (1 + (furthestReach / style.swingWithin) ** 2));
        const side = fliesBackwards(from, pivot1, world, style) ? 1 : -1;
        const linedUpOn = norm(add(scale(route, side * Math.cos(tilt)), scale(len(above) > 1e-6 ? norm(above) : ([1, 0, 0] as Vec3), Math.sin(tilt))));
        const farOut = 1 - 1 / (1 + (furthestReach / style.swingWithin) ** 2);
        if (crossing) dirIn = slerp(dirFar, scale(route, side), facing * farOut);
        dirFar = slerp(dirFar, linedUpOn, facing * farOut);
        if (!crossing) dirIn = dirFar;
    }
    // 1 on the way out of a crossing, 0 on the way in, blended across the middle.
    const wayOutAt = (e: number) => 1 - smoothstep(furthest / STEPS - 0.1, furthest / STEPS + 0.1, e);
    const armAt = (k: number, e: number): Vec3 => {
        if (kFar <= 0 || kFar >= 1) return globeSlerp(dir0, dir1, k);
        const far = dirIn === dirFar ? dirFar : slerp(dirIn, dirFar, wayOutAt(e));
        return k < kFar ? globeSlerp(dir0, far, k / kFar) : globeSlerp(far, dir1, (k - kFar) / (1 - kFar));
    };
    const swing = kFar <= 0 || kFar >= 1 ? angleBetween(dir0, dir1) : angleBetween(dir0, dirFar) + angleBetween(dirIn, dir1);
    // The camera at fraction e along the path, with k the share of the swing done. A camera that faces its travel
    // turns the pull-back into looking ahead on the way out and into hanging back on the way in, and runs on along
    // the route as it sets off, so the turn and the getaway blend into one motion.
    const shape = (
        e: number,
        swingDone?: number
    ): {
        pos: Vec3;
        target: Vec3;
        k: number;
        reach: number;
    } => {
        const [slid, reach] = zoom.at(e);
        const k = swingDone ?? swung(e);
        const arm = armAt(k, e);
        const direct = reach0 * Math.pow(reach1 / reach0, e);
        const pulledBack = reach - direct;
        const pivot = lerp(pivot0, pivot1, slid);
        const wayOut = wayOutAt(e);
        const linedUpShare = crossing ? ease(k < kFar ? k / kFar : (1 - k) / (1 - kFar)) * wayOut : 0;
        const drawnBack = crossing ? Math.max(0, standOff - direct) * linedUpShare : direct * style.lift * Math.sin(Math.PI * k) * (Math.min(swing, Math.PI) / Math.PI);
        const comingIn = crossing ? 1 - wayOut : 0;
        const armLength = direct + drawnBack + pulledBack * (1 - facing);
        const alongRoute = route ? -dot(arm, route) * facing : 0;
        const lookAhead = route ? scale(route, alongRoute * pulledBack * (1 - comingIn)) : ([0, 0, 0] as Vec3);
        const lifted = crossing ? (k < kFar ? smoothstep(0, 1, k / kFar) : 1) * wayOut * facing : 0;
        const raised = scale(over, dot(scale(arm, armLength), over) * lifted);
        const hangsBack = route ? scale(route, -alongRoute * pulledBack * comingIn) : ([0, 0, 0] as Vec3);
        const runOn = route ? scale(route, alongRoute * pulledBack * RUN_ON * wayOut) : ([0, 0, 0] as Vec3);
        return { pos: add(add(add(pivot, scale(arm, armLength)), runOn), hangsBack), target: add(add(add(pivot, lerp(look0, look1, k)), lookAhead), raised), k, reach };
    };
    // Faster-than-light needs the camera out in open space, looking along its route (either way), with the swing
    // out finished and the swing in not yet begun. The stretch where that holds is found once the timing is known.
    const clearOfSwing = 3 * style.swingWithin;
    const atFurthest = shape(furthest / STEPS, kFar);
    const crossingView = norm(sub(atFurthest.target, atFurthest.pos));
    const offLine = route ? angleBetween(crossingView, route) / RAD : 90;
    const offCourse = Math.min(offLine, 180 - offLine);
    const canLineUp = smoothstep(clearOfSwing, 2 * clearOfSwing, furthestReach) * (1 - smoothstep(20, 35, offCourse));
    const linedUp = (s: { k: number }) => 1 - smoothstep(0.0002, 0.002, Math.abs(s.k - kFar));
    // The direction the path sets off in, and how much of the camera's current velocity already goes that way.
    const EPS = 1e-4;
    const atStart = crossing ? 0 : undefined;
    const setOff = scale(sub(shape(EPS, atStart).pos, shape(-EPS, atStart).pos), 1 / (2 * EPS));
    const setOffTarget = scale(sub(shape(EPS, atStart).target, shape(-EPS, atStart).target), 1 / (2 * EPS));
    const along = dot(setOff, setOff) > 1e-12 ? Math.max(0, dot(from.vel, setOff) / dot(setOff, setOff)) : 0;
    // Timing. A clock runs 0 to 1 over the move and the ease maps it to progress; each part of the clock gets the
    // seconds its pace needs, plus more for a swing that needs it, more mid-way on a long trip, and more for a
    // gentler landing.
    const unhurried = Math.max(style.shortest, style.pace * (zoom.size + swing));
    const paced = along > 0 ? Math.max(style.shortest, Math.min(unhurried, HEAD_START / along)) : unhurried;
    const CLOCK = 480;
    const span = dist(pivot0, pivot1);
    const lingering = span > style.linger.beyond ? style.linger.seconds * Math.log10(span / style.linger.beyond) : 0;
    const landingFrom = Math.min(0.95, Math.max(0, style.landing.from));
    const secondsPer = (x: number, pace: number) => {
        const landing = style.landing.slower > 1 ? 1 / (1 - (1 - 1 / style.landing.slower) * smoothstep(landingFrom, 1, x)) : 1;
        return (pace + lingering * (1 - Math.cos(2 * Math.PI * x))) * landing;
    };
    const readings = Array.from({ length: CLOCK + 1 }, (_, i) => i);
    const build = Math.min(1, Math.max(0, style.swingBuild ?? 0));
    // Lays a swing out in its own time: its speed ramps up over `ramp` of the time and down over the last `ramp`,
    // holding between (or still building towards the top, by `build`). Gives the share done at a time and the
    // average speed as a share of the top.
    const layOutInTime = (ramp: number, build: number) => {
        const N = 240;
        const speed = (tau: number) => smoothstep(0, ramp, tau) * (1 - smoothstep(1 - ramp, 1, tau)) * (1 - build * (1 - smoothstep(0, 1 - ramp, tau)));
        const speeds = Array.from({ length: N + 1 }, (_, i) => speed(i / N));
        const done = [0];
        for (let i = 0; i < N; i++) done.push(done[i] + (speeds[i] + 4 * speed((i + 0.5) / N) + speeds[i + 1]) / (6 * N));
        const average = done[N];
        const share = (tau: number) => {
            const at = Math.min(1, Math.max(0, tau)) * N;
            const i = Math.min(N - 1, Math.floor(at));
            const u = at - i;
            const straight = (speeds[i] * u + ((speeds[i + 1] - speeds[i]) * u * u) / 2) / N;
            const rest = (done[i + 1] - done[i] - (speeds[i] + speeds[i + 1]) / (2 * N)) * u * u * (3 - 2 * u);
            return (done[i] + straight + rest) / average;
        };
        return { share, average };
    };
    let duration: number;
    let clockAt: (t: number) => number;
    let swungAt: (t: number) => number = () => 0;
    // A crossing is timed from both ends to the middle. While a swing is under way the clock runs slow so the
    // camera stays by the planet; it comes up to pace over the second half of the swing, so turning and leaving
    // overlap. Each swing is then lengthened until the view itself keeps under the style's turn limit.
    if (crossing) {
        const reaches = readings.map((i) => zoom.at(ease(i / CLOCK))[1]);
        const far = reaches.indexOf(Math.max(...reaches));
        const clear = 3 * style.swingWithin;
        let [out, back] = [reaches.findIndex((r, i) => i > 0 && r >= clear), reaches.findLastIndex((r, i) => i < CLOCK && r >= clear)];
        if (out < 0 || out > far) out = far;
        if (back < far) back = far;
        const [xOut, xIn, xFar] = [out / CLOCK, back / CLOCK, far / CLOCK];
        const [swingOut, swingIn] = [angleBetween(dir0, dirFar) / RAD, angleBetween(dirIn, dir1) / RAD];
        const STEP = 1 / 480;
        const BLEND = 0.5;
        const march = (sense: 1 | -1, turnTime: number, done: number) => {
            const start = sense === 1 ? 0 : 1;
            const speed = (x: number) => 1 / secondsPer(Math.min(1, Math.max(0, x)), paced);
            const run = (slow: number, until: number) => {
                const xs = [start];
                let x = start;
                for (let n = 0; n < 200000 && sense * (x - until) < 0; n++) {
                    const t = n * STEP;
                    const held = (at: number) => (at >= turnTime ? 1 : slow + (1 - slow) * smoothstep(turnTime * (1 - BLEND), turnTime, at));
                    const half = x + sense * speed(x) * held(t) * (STEP / 2);
                    x += sense * speed(half) * held(t + STEP / 2) * STEP;
                    xs.push(x);
                }
                return xs;
            };
            const reached = (xs: number[], t: number) => xs[Math.min(xs.length - 1, Math.round(t / STEP))];
            const target = done;
            let slow = 1;
            if (turnTime > 0 && sense * (reached(run(1, start + sense * (target + 0.01)), turnTime) - start) > target) {
                let [lo, hi] = [0, 1];
                for (let k = 0; k < 22; k++) {
                    slow = (lo + hi) / 2;
                    if (sense * (reached(run(slow, start + sense * (target + 0.01)), turnTime) - start) > target) hi = slow;
                    else lo = slow;
                }
            }
            const xs = run(slow, xFar);
            const took = Math.max(turnTime, xs.findIndex((x) => sense * (x - start) >= target) * STEP);
            const n = xs.length - 1;
            const lasts = n < 1 ? 0 : (n - 1 + (xFar - xs[n - 1]) / (xs[n] - xs[n - 1])) * STEP;
            return { xs, took, lasts };
        };
        const lookUp = (xs: number[], t: number) => {
            const at = Math.min(xs.length - 1, Math.max(0, t / STEP));
            const i = Math.min(xs.length - 2, Math.floor(at));
            return xs[i] + (xs[i + 1] - xs[i]) * (at - i);
        };
        const swingTime = (degrees: number, build: number) => {
            if (degrees < 0.5) return 0;
            let time = degrees / style.swing + style.swingEase;
            for (let n = 0; n < 8; n++) time = Math.max(degrees / style.swing + style.swingEase, degrees / style.swing / layOutInTime(Math.min(0.5, style.swingEase / time), build).average);
            return time;
        };
        duration = 0;
        clockAt = () => 0;
        const builds = build > 0 ? [build, build / 2, 0] : [0];
        for (const building of builds) {
            let [timeOut, timeIn] = [swingTime(swingOut, building), Math.max(swingTime(swingIn, building), style.landing.settle ?? 0)];
            let kept = false;
            for (let round = 0; round < 5; round++) {
                const [outward, inward] = [march(1, timeOut, xOut), march(-1, timeIn, 1 - xIn)];
                const [outLasts, inLasts] = [outward.lasts, inward.lasts];
                const whole = outLasts + inLasts;
                duration = whole;
                clockAt = (t: number) => (t <= 0 ? 0 : t >= whole ? 1 : t <= outLasts ? lookUp(outward.xs, t) : lookUp(inward.xs, whole - t));
                const [laidOut, laidIn] = [
                    layOutInTime(Math.min(0.5, style.swingEase / Math.max(1e-9, outward.took)), building),
                    layOutInTime(Math.min(0.5, style.swingEase / Math.max(1e-9, inward.took)), building),
                ];
                swungAt = (t: number) => {
                    if (t <= outward.took) return 0.5 * laidOut.share(t / Math.max(1e-9, outward.took));
                    if (t >= whole - inward.took) return 1 - 0.5 * laidIn.share((whole - t) / Math.max(1e-9, inward.took));
                    return 0.5;
                };
                const fastest = (from: number, to: number) => {
                    let worst = 0;
                    let last: Vec3 | null = null;
                    const TICK = 1 / 60;
                    for (let t = from; t <= to; t += TICK) {
                        const at = shape(ease(clockAt(t)), swungAt(t));
                        const view = norm(sub(at.target, at.pos));
                        if (last) worst = Math.max(worst, angleBetween(last, view) / TICK);
                        last = view;
                    }
                    return worst / (style.swing * RAD);
                };
                const [overOut, overIn] = [fastest(0, Math.min(outLasts, outward.took + 1)), fastest(Math.max(outLasts, whole - inward.took - 1), whole)];
                kept = overOut <= 0.99 && overIn <= 0.99;
                if (overOut <= 0.99 && overIn <= 0.99) break;
                if (overOut > 0.99) timeOut = outward.took * (overOut / 0.97);
                if (overIn > 0.99) timeIn = inward.took * (overIn / 0.97);
            }
            if (kept) break;
        }
    } else {
        // Round one planet: the swing is laid along the path, and the clock slows wherever the view would turn faster
        // than the style allows (its near limit, loosening to its far limit with distance).
        const views = readings.map((i) => {
            const at = shape(ease(i / CLOCK));
            return { view: norm(sub(at.target, at.pos)), reach: at.reach };
        });
        let turning = views.map((_, i) => (angleBetween(views[Math.max(0, i - 1)].view, views[Math.min(CLOCK, i + 1)].view) * CLOCK) / (Math.min(CLOCK, i + 1) - Math.max(0, i - 1)));
        for (let pass = 0; pass < 2; pass++) turning = turning.map((v, i) => (turning[Math.max(0, i - 1)] + 2 * v + turning[Math.min(CLOCK, i + 1)]) / 4);
        const rate = readings.map((i) => {
            const loosened = smoothstep(Math.log(style.swingWithin / 4), Math.log(style.swingWithin), Math.log(Math.max(1e-6, views[i].reach)));
            const limit = (style.swing + Math.max(0, style.swingFar - style.swing) * loosened) * RAD;
            return secondsPer(i / CLOCK, (paced ** 6 + (turning[i] / limit) ** 6) ** (1 / 6));
        });
        const elapsed = [0];
        for (let i = 1; i <= CLOCK; i++) elapsed.push(elapsed[i - 1] + (rate[i - 1] + rate[i]) / 2 / CLOCK);
        // A move that is to be slower takes that many times longer all the way through, on the same path and with the
        // same easing, though never less than the style's shortest.
        const stretch = Math.max(slower, Math.min(1, style.shortest / elapsed[CLOCK]));
        if (stretch !== 1) for (const i of readings) [rate[i], elapsed[i]] = [rate[i] * stretch, elapsed[i] * stretch];
        const whole = elapsed[CLOCK];
        duration = whole;
        clockAt = (t: number) => {
            if (t <= 0) return t / rate[0];
            if (t >= whole) return 1;
            let [lo, hi] = [0, CLOCK];
            while (hi - lo > 1) {
                const mid = (lo + hi) >> 1;
                if (elapsed[mid] <= t) lo = mid;
                else hi = mid;
            }
            const h = elapsed[hi] - elapsed[lo];
            const u = (t - elapsed[lo]) / h;
            const [u2, u3] = [u * u, u * u * u];
            return (2 * u3 - 3 * u2 + 1) * (lo / CLOCK) + (u3 - 2 * u2 + u) * (h / rate[lo]) + (-2 * u3 + 3 * u2) * (hi / CLOCK) + (u3 - u2) * (h / rate[hi]);
        };
    }
    // Velocity along the new path carries on as progress; the rest is run off over a short time.
    const carried = Math.min(along, HEAD_START / duration);
    const progress = (t: number) => ease(clockAt(t)) + carried * duration * headStart(t / duration);
    const stray = sub(from.vel, scale(setOff, carried));
    const strayTarget = sub(from.targetVel, scale(setOffTarget, carried));
    const runOff = Math.max(1e-3, Math.min(style.momentum, duration, len(arm0) / Math.max(len(stray), len(strayTarget), 1e-9)));
    const plain = (
        t: number
    ): {
        pos: Vec3;
        target: Vec3;
        k: number;
        reach: number;
    } => {
        const s = shape(progress(t), crossing ? swungAt(t) : undefined);
        const off = runOff * headStart(t / runOff);
        return { pos: keepClear(add(s.pos, scale(stray, off))), target: add(s.target, scale(strayTarget, off)), k: s.k, reach: s.reach };
    };
    // When the camera is lined up out in open space, in seconds into the move.
    let [linedUpFrom, linedUpUntil] = [Infinity, -Infinity];
    if (canLineUp > 0) {
        const SAMPLES = 480;
        let lastView: Vec3 | null = null;
        for (let i = 0; i <= SAMPLES; i++) {
            const t = (i / SAMPLES) * duration;
            const s = plain(t);
            const view = norm(sub(s.target, s.pos));
            const steady = lastView !== null && angleBetween(view, crossingView) < 0.5 * RAD;
            lastView = view;
            if (!steady || linedUp(s) < 1 || dist(s.pos, pivot0) < clearOfSwing || dist(s.pos, pivot1) < clearOfSwing) continue;
            linedUpFrom = Math.min(linedUpFrom, t);
            linedUpUntil = Math.max(linedUpUntil, t);
        }
    }
    // Faster-than-light fades in over the style's fadeIn from the start of that stretch and out over fadeOut before
    // its end; a short stretch shortens both fades together.
    const ftlAt = (
        s: {
            k: number;
        },
        t: number
    ) => {
        if (!(linedUpUntil > linedUpFrom)) return 0;
        const fit = Math.min(1, (linedUpUntil - linedUpFrom) / Math.max(1e-6, style.ftl.fadeIn + style.ftl.fadeOut));
        const coming = smoothstep(linedUpFrom, linedUpFrom + style.ftl.fadeIn * fit, t);
        const going = 1 - smoothstep(linedUpUntil - style.ftl.fadeOut * fit, linedUpUntil, t);
        return canLineUp * coming * going * linedUp(s);
    };
    const yaw = (s: { pos: Vec3; target: Vec3 }) => Math.atan2(s.target[0] - s.pos[0], -(s.target[2] - s.pos[2]));
    const H = 1e-3;
    return {
        duration,
        at(time: number): CameraState {
            const t = Math.min(duration, Math.max(0, time));
            const before = plain(t - H);
            const now = plain(t);
            const after = plain(t + H);
            const vel = scale(sub(after.pos, before.pos), 1 / (2 * H));
            const speed = len(vel);
            const fast = smoothstep(style.lensKick.from, style.lensKick.full, speed);
            const ftl = ftlAt(now, t);
            const jolt = Math.min(1, (Math.abs(ftlAt(after, t + H) - ftlAt(before, t - H)) / (2 * H)) * 0.25);
            const surge = speed > 1e-6 ? Math.abs(dist(after.pos, now.pos) - dist(now.pos, before.pos)) / (H * H) / speed : 0;
            const shakeLevel = Math.max(fast * smoothstep(style.shake.from, style.shake.full, surge), jolt) ** 2;
            const amount = style.shake.degrees * shakeLevel;
            const x = t * style.shake.frequency;
            const turn = yaw(after) - yaw(before);
            const yawRate = (turn - 2 * Math.PI * Math.round(turn / (2 * Math.PI))) / (2 * H) / RAD;
            return {
                pos: now.pos,
                vel,
                target: now.target,
                targetVel: scale(sub(after.target, before.target), 1 / (2 * H)),
                fov: blend(from.fov, to.fov, now.k),
                roll: blend(from.roll, to.roll, now.k),
                hero: [blend(from.hero[0], to.hero[0], now.k), blend(from.hero[1], to.hero[1], now.k)] as Vec2,
                kick: style.lensKick.degrees * smoothstep(style.lensKick.from, style.lensKick.full, speed),
                lean: 0 - style.lean * yawRate,
                shake: [amount * noise(x, 1), amount * noise(x, 8), amount * 0.5 * noise(x, 14)],
                shakeLevel,
                ftl,
                heading: speed > 1e-9 ? scale(vel, 1 / speed) : [0, 0, 1],
                speed,
                u: t / duration,
                t,
            };
        },
    };
}
