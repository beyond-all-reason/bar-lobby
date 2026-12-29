// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// The second planner, chosen by a style with `planner: "curves"`. Same inputs and output as planMove.
//
// The path is Bézier pieces and one straight line, joined so the direction of travel never breaks. Between two
// planets: a way out to a jump point (going past the side of the planet it leaves if that is in the way), a
// straight crossing to a drop point in front of the destination, and a settle onto the shot along its line of
// sight. Round one planet: one curve. Setting off, the view turns towards the line on an easing of its own while
// the camera already moves; in the settle the camera keeps looking at a point that slides from the planet's
// centre to the shot's target.
//
// Progress is counted in how much the picture changes: distance relative to the nearest planet, plus turning. One
// cubic easing is laid over that whole measure, so the move has no joins in time. The crossing is the exception:
// it may be boosted to many times the pace, and faster-than-light follows the camera's speed through it.
//
// A move re-aimed in flight starts where the camera is and looking where it looked, but does not keep its speed.
//
// A move round one planet can be asked to take several times longer than the style would make it (`slower`): the
// path and the easing are the same, and every moment of the move comes that many times later.

import { noise } from "./noise";
import type { CameraMotion, CameraPath, CameraRest, CameraState, CurveStyle, Solid, Style, Vec2, Vec3 } from "./types";
import { add, sub, scale, cross, dot, len, dist, norm, mix, angleBetween, globeSlerp, smoothstep } from "./vec";
const RAD = Math.PI / 180;
// Radii from the planet being left at which the camera counts as well away: the latest the crossing climbs.
const DEPART = 40;
// Share of the speed's rise (in log terms) by which faster-than-light is fully on, and of its fall to go off.
const FULL_BY = 0.85;
// Seconds either side over which the turn rate is averaged for the bank.
const BANK_OVER = 0.2;
// The shortest an opening turn may be, in seconds, so a small one is not a flick.
const LEAST_TURN = 1.4;
type Bezier = Vec3[];
// A point on a Bézier curve of any degree (de Casteljau).
function bezier(points: Bezier, s: number): Vec3 {
    let level = points;
    while (level.length > 1) level = level.slice(1).map((p, i) => add(scale(level[i], 1 - s), scale(p, s)));
    return level[0];
}
// A quintic that leaves p0 along `leaving` and arrives at p1 along `arriving`, straight at both ends.
function between(p0: Vec3, leaving: Vec3, p1: Vec3, arriving: Vec3): Bezier {
    const h = dist(p0, p1) / 5;
    return [p0, add(p0, scale(leaving, h)), add(p0, scale(leaving, 2 * h)), sub(p1, scale(arriving, 2 * h)), sub(p1, scale(arriving, h)), p1];
}
// Minimum-jerk ease from 0 to 1.
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (10 + x * (-15 + 6 * x)));
/** A CSS-style cubic-bezier easing; `steepest` is its greatest slope relative to its average. */
export function easingCurve(handles: [number, number, number, number]): {
    at(x: number): number;
    steepest: number;
} {
    const [x1, x2] = [Math.min(1, Math.max(0, handles[0])), Math.min(1, Math.max(0, handles[2]))];
    const [y1, y2] = [handles[1], handles[3]];
    const X = (s: number) => 3 * (1 - s) * (1 - s) * s * x1 + 3 * (1 - s) * s * s * x2 + s * s * s;
    const Y = (s: number) => 3 * (1 - s) * (1 - s) * s * y1 + 3 * (1 - s) * s * s * y2 + s * s * s;
    const slopeX = (s: number) => 3 * (1 - s) * (1 - s) * x1 + 6 * (1 - s) * s * (x2 - x1) + 3 * s * s * (1 - x2);
    // Planning a move asks for this tens of thousands of times, in the frame the player clicked in. Newton's steps
    // find the place in a handful of tries; each is kept inside a bracket round the answer, which is halved
    // instead whenever a step would leave it (the curve is flat at an end with a handle there).
    const at = (x: number) => {
        if (x <= 0) return 0;
        if (x >= 1) return 1;
        let [lo, hi] = [0, 1];
        let s = x;
        for (let i = 0; i < 60; i++) {
            const error = X(s) - x;
            if (error < 0) lo = s;
            else hi = s;
            if (Math.abs(error) < 1e-15 || hi - lo < 1e-15) break;
            const slope = slopeX(s);
            const step = slope > 1e-12 ? s - error / slope : Number.NaN;
            s = step > lo && step < hi ? step : (lo + hi) / 2;
        }
        return Y(s);
    };
    let steepest = 0;
    for (let i = 0; i < 400; i++) steepest = Math.max(steepest, (at((i + 1) / 400) - at(i / 400)) * 400);
    return { at, steepest };
}
// A monotone cubic interpolant (Fritsch-Carlson) through points with rising x, used to invert the measure.
function monotone(xs: number[], ys: number[]): (x: number) => number {
    const n = xs.length;
    const slopes: number[] = [];
    for (let i = 0; i < n - 1; i++) slopes.push((ys[i + 1] - ys[i]) / Math.max(1e-300, xs[i + 1] - xs[i]));
    const tangents = xs.map((_, i) => (i === 0 ? slopes[0] : i === n - 1 ? slopes[n - 2] : slopes[i - 1] * slopes[i] <= 0 ? 0 : (2 * slopes[i - 1] * slopes[i]) / (slopes[i - 1] + slopes[i])));
    return (x: number) => {
        if (x <= xs[0]) return ys[0];
        if (x >= xs[n - 1]) return ys[n - 1];
        let [lo, hi] = [0, n - 1];
        while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (xs[mid] <= x) lo = mid;
            else hi = mid;
        }
        const h = xs[hi] - xs[lo];
        if (h <= 0) return ys[lo];
        const u = (x - xs[lo]) / h;
        const [u2, u3] = [u * u, u * u * u];
        return (2 * u3 - 3 * u2 + 1) * ys[lo] + (u3 - 2 * u2 + u) * h * tangents[lo] + (-2 * u3 + 3 * u2) * ys[hi] + (u3 - u2) * h * tangents[hi];
    };
}
// The body a point lies on (within three radii).
function bodyAt(point: Vec3, world: Solid[]): Solid | undefined {
    return world.find((body) => dist(point, body.position) < 3 * body.radius);
}
// The body a camera is beside (within 30 radii), nearest in radii.
function bodyBeside(pos: Vec3, world: Solid[]): Solid | undefined {
    let best: Solid | undefined;
    for (const body of world) if (dist(pos, body.position) < 30 * body.radius && (!best || dist(pos, body.position) / body.radius < dist(pos, best.position) / best.radius)) best = body;
    return best;
}
// A cubic from p0 to p1 round a centre, near a circular arc, with its handles lengthened until it keeps `floor`
// from the centre. `setOff` fixes the leaving direction.
function around(p0: Vec3, p1: Vec3, centre: Vec3, floor: number, setOff?: Vec3): Bezier {
    const [a0, a1] = [sub(p0, centre), sub(p1, centre)];
    const [r0, r1] = [len(a0), len(a1)];
    const chord = sub(p1, p0);
    if (r0 < 1e-9 || r1 < 1e-9 || len(chord) < 1e-9) return [p0, add(p0, scale(chord, 1 / 3)), sub(p1, scale(chord, 1 / 3)), p1];
    const [e0, e1] = [scale(a0, 1 / r0), scale(a1, 1 / r1)];
    const theta = angleBetween(e0, e1);
    const turn = cross(e0, e1);
    const axis = len(turn) > 1e-6 ? norm(turn) : norm(cross(e0, Math.abs(e0[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const [t0, t1] = [cross(axis, e0), cross(axis, e1)];
    const k = (4 / 3) * Math.tan(theta / 4);
    for (let grow = 1, tries = 0; ; grow *= 1.2, tries++) {
        const c1 = setOff ? add(p0, scale(setOff, Math.max(k * r0 * grow, len(chord) / 3))) : add(p0, scale(t0, k * r0 * grow));
        const curve: Bezier = [p0, c1, sub(p1, scale(t1, k * r1 * grow)), p1];
        let nearest = Infinity;
        for (let i = 1; i < 40; i++) nearest = Math.min(nearest, dist(bezier(curve, i / 40), centre));
        if (nearest >= Math.min(floor, r0, r1) - 1e-9 || tries >= 12) return curve;
    }
}
// One piece of the path, q running 0 to 1. A piece with `look` keeps a point in view and `ks` is the view's
// progress at its ends; one without is part of the way out, where the view is the opening turn. `slow` divides
// its pace, and `crossing` marks the boosted straight line.
interface Piece {
    pos(q: number): Vec3;
    look?: (q: number) => Vec3;
    ks: [number, number];
    slow: number;
    crossing: boolean;
}
/**
 * Plan a move along the curves path. The style must carry its curve settings. `slower` is how many times longer
 * than the style would make it a move round one planet is to take; a trip between planets takes no notice of it.
 */
export function planCurve(from: CameraMotion, to: CameraRest, world: Solid[], style: Style, slower = 1): CameraPath {
    const set: CurveStyle | undefined = style.curve;
    if (!set) throw new Error(`Style '${style.id}' plans with curves but has no curve settings`);
    const [p0, p1] = [from.pos, to.pos];
    const [v0, v1] = [norm(sub(from.target, from.pos)), norm(sub(to.target, to.pos))];
    const [d0, d1] = [Math.max(1e-6, dist(from.pos, from.target)), Math.max(1e-6, dist(to.pos, to.target))];
    const [body0, body1] = [bodyAt(from.target, world) ?? bodyBeside(from.pos, world), bodyAt(to.target, world)];
    const speed0 = len(from.vel);
    const moving = speed0 > 1e-6 ? scale(from.vel, 1 / speed0) : undefined;
    // Keep clear of planets by the style's clearance, unless an end of the move is nearer.
    const floors = world.map((body) => ({ centre: body.position, floor: Math.min((1 + style.clearance) * body.radius, dist(p0, body.position), dist(p1, body.position)) }));
    const floorOf = (body?: Solid) => (body ? (floors.find((f) => f.centre === body.position)?.floor ?? 0) : 0);
    const keepClear = (pos: Vec3): Vec3 => {
        for (const { centre, floor } of floors) {
            const off = sub(pos, centre);
            const d = len(off);
            if (d < floor) pos = add(centre, scale(d > 1e-9 ? scale(off, 1 / d) : ([0, 1, 0] as Vec3), floor));
        }
        return pos;
    };
    // The local scale of the picture at a point: the distance to the nearby planet, or less than either between two.
    const near = [body0?.position, body1?.position].filter((c, i, all): c is Vec3 => c !== undefined && all.indexOf(c) === i);
    const scaleAt = (pos: Vec3) => {
        if (near.length === 0) return Math.max(1e-6, mix(d0, d1, 0.5));
        let sum = 0;
        for (const centre of near) sum += 1 / Math.max(1e-6, dist(pos, centre));
        return 1 / sum;
    };
    // 1. The path.
    const pieces: Piece[] = [];
    let ahead: Vec3 | undefined;
    const crossing = body1 !== undefined && body0 !== body1 && dist(p0, body1.position) > 2 * set.dropAt * dist(p1, body1.position);
    if (!crossing) {
        const centre = body1?.position ?? body0?.position;
        const curve: Bezier = centre ? around(p0, p1, centre, floorOf(body1 ?? body0), moving) : [p0, add(p0, scale(sub(p1, p0), 1 / 3)), sub(p1, scale(sub(p1, p0), 1 / 3)), p1];
        pieces.push({ pos: (q) => bezier(curve, q), look: (q) => add(from.target, scale(sub(to.target, from.target), smooth(q))), ks: [0, 1], slow: 1, crossing: false });
    } else {
        const b = body1.position;
        const out = dist(p1, b);
        let jump = p0;
        let wayOut: Bezier | undefined;
        if (body0) {
            const a = body0.position;
            const along = norm(sub(b, a));
            const off = sub(p0, a);
            const before = dot(off, along);
            const aside = sub(off, scale(along, before));
            const up = sub([0, 1, 0], scale(along, along[1]));
            const room = 1.03 * floorOf(body0);
            const sideways = norm(add(aside, scale(len(up) > 1e-6 ? norm(up) : ([1, 0, 0] as Vec3), 0.3 * room)));
            const clear = before < 0 ? Math.max(len(aside), room * smoothstep(0, room, -before)) : len(aside);
            if (len(aside) > clear - 1e-9) {
                jump = add(p0, scale(along, 0.6 * len(off)));
                wayOut = between(p0, moving ?? norm(sub(jump, p0)), jump, norm(sub(b, jump)));
            } else {
                for (let wider = 1, tries = 0; ; wider *= 1.15, tries++) {
                    const abeam = add(a, scale(sideways, clear * wider));
                    const past = norm(sub(abeam, p0));
                    const h = dist(p0, abeam) / 2;
                    jump = add(abeam, add(scale(norm(add(past, along)), h), scale(along, 2 * h)));
                    const onto = norm(sub(b, jump));
                    wayOut = [p0, add(p0, scale(moving ?? past, h)), abeam, sub(jump, scale(onto, 2 * h)), sub(jump, scale(onto, h)), jump];
                    let nearest = Infinity;
                    for (let i = 1; i < 60; i++) nearest = Math.min(nearest, dist(bezier(wayOut, i / 60), a));
                    if (nearest >= floorOf(body0) - 1e-9 || tries >= 10) break;
                }
            }
        }
        const line = norm(sub(b, jump));
        ahead = line;
        const reach = dist(jump, b);
        const drop = sub(b, scale(line, Math.min(set.dropAt * out, 0.4 * reach)));
        if (wayOut) {
            const curve = wayOut;
            pieces.push({ pos: (q) => bezier(curve, q), ks: [0, 0.5], slow: 1, crossing: false });
        }
        const length = dist(jump, drop);
        const [from0, to1] = [body0 ? dist(jump, body0.position) : scaleAt(jump), dist(drop, b)];
        const [s0, s1] = [Math.log(from0 / (length + to1)), Math.log((length + from0) / to1)];
        const onLine = (q: number) => {
            const e = Math.exp(s0 + (s1 - s0) * q);
            return Math.min(length, Math.max(0, ((length + to1) * e - from0) / (1 + e)));
        };
        pieces.push({
            pos: (q) => add(jump, scale(line, onLine(q))),
            ks: [0, 0.5],
            slow: 1,
            crossing: true,
        });
        const direct = between(drop, line, p1, v1);
        let nearest = Infinity;
        for (let i = 1; i < 40; i++) nearest = Math.min(nearest, dist(bezier(direct, i / 40), b));
        const curve = nearest >= Math.min(floorOf(body1), out) - 1e-9 ? direct : around(drop, p1, b, floorOf(body1), line);
        pieces.push({ pos: (q) => bezier(curve, q), look: (q) => add(b, scale(sub(to.target, b), smooth(q))), ks: [0.5, 1], slow: Math.max(1e-3, set.settle), crossing: false });
    }
    // 2. The measure: what the picture does along each piece, moving and turning together. The opening turn is not
    // counted here; it is laid out in time below and never holds the camera back.
    const N = 480;
    const turnCounts = Math.max(1, set.pace / Math.max(1e-6, set.turnLimit * RAD));
    const pictures = pieces.map((piece) => {
        const done = [0];
        const viewAt = (q: number, pos: Vec3) => (piece.look ? norm(sub(piece.look(q), pos)) : v0);
        let last = piece.pos(0);
        let lastView = viewAt(0, last);
        const share: [number, number] = [1, 1];
        for (let i = 1; i <= N; i++) {
            const now = piece.pos(i / N);
            const view = viewAt(i / N, now);
            const moved = dist(now, last) / scaleAt(scale(add(now, last), 0.5));
            const turned = (piece.look ? angleBetween(view, lastView) : 0) * turnCounts;
            const both = Math.hypot(moved, turned);
            if (i === 1) share[0] = both > 0 ? moved / both : 1;
            if (i === N) share[1] = both > 0 ? moved / both : 1;
            done.push(done[i - 1] + both);
            [last, lastView] = [now, view];
        }
        let away = 0;
        if (piece.crossing && body0) {
            for (let i = 0; i <= N; i++) {
                away = done[i];
                if (dist(piece.pos(i / N), body0.position) >= DEPART * body0.radius) break;
            }
        }
        return { done, total: done[N], moving: share, away };
    });
    interface Laid {
        piece: Piece;
        from: number;
        until: number;
        starts: number;
        size: number;
        along: (done: number) => number;
        climbs: number;
        up: number;
        down: number;
        setsOff: number;
    }
    // Lays the pieces out in the measure. The crossing starts at the pace it is handed, climbs to its boost, holds,
    // and comes down to the settle's pace; it is boosted less, or not at all, when it is too short for that.
    // `easedOff` slows the way out; `begins` is how far into the crossing its climb starts.
    let laid: Laid[] = [];
    let whole = 0;
    const layOut = (easedOff: number, begins: number) => {
        const slowOf = (index: number) => (!pieces[index].look && !pieces[index].crossing ? easedOff : pieces[index].slow);
        laid = [];
        whole = 0;
        pieces.forEach((piece, index) => {
            const { done, total } = pictures[index];
            const steps = done.map((_, i) => i / N);
            if (!piece.crossing || total <= 0) {
                const slow = slowOf(index);
                const size = total * slow;
                laid.push({
                    piece,
                    from: 0,
                    until: 0,
                    starts: whole,
                    size,
                    along:
                        size > 0
                            ? monotone(
                                  done.map((d) => d * slow),
                                  steps
                              )
                            : () => 1,
                    climbs: 0,
                    up: 0,
                    down: size,
                    setsOff: 1,
                });
                whole += size;
                return;
            }
            const before = index > 0 ? pictures[index - 1].moving[1] / slowOf(index - 1) : 1 / easedOff;
            const after = index < pieces.length - 1 ? pictures[index + 1].moving[0] / slowOf(index + 1) : 1;
            const [setsOff, ends] = [Math.max(1e-3, before / Math.max(1e-3, pictures[index].moving[0])), Math.max(1e-3, after)];
            const lengths = [style.ftl.fadeIn * set.pace, set.hold * set.pace, style.ftl.fadeOut * set.pace];
            const rampDone = (lo: number, hi: number) => {
                let sum = 0;
                for (let i = 0; i < 64; i++) sum += (lo * Math.pow(hi / lo, smoothstep(0, 1, (i + 0.5) / 64))) / 64;
                return sum;
            };
            const needs = (boost: number) => lengths[0] * rampDone(setsOff, boost) + lengths[1] * boost + lengths[2] * rampDone(boost, ends);
            const least = Math.max(1, setsOff, ends);
            const climbs = Math.min(Math.max(0, begins), pictures[index].away, 0.45 * total) / setsOff;
            const rest = total - climbs * setsOff;
            let [boost, fit, hold] = [Math.max(least, set.boost), 1, lengths[1]];
            if (needs(boost) <= rest) {
                hold = lengths[1] + (rest - needs(boost)) / boost;
            } else if (needs(least) <= rest) {
                let [lo, hi] = [least, boost];
                for (let i = 0; i < 40; i++) {
                    const mid = (lo + hi) / 2;
                    if (needs(mid) <= rest) lo = mid;
                    else hi = mid;
                }
                boost = lo;
            } else {
                boost = least;
                fit = rest / needs(least);
                hold = lengths[1] * fit;
            }
            const [up, down] = [climbs + lengths[0] * fit, climbs + lengths[0] * fit + hold];
            const size = down + lengths[2] * fit;
            const paceAt = (w: number) =>
                w < climbs ? setsOff : w < up ? setsOff * Math.pow(boost / setsOff, smoothstep(climbs, up, w)) : w < down ? boost : boost * Math.pow(ends / boost, smoothstep(down, size, w));
            const M = 720;
            const picture = [0];
            for (let i = 1; i <= M; i++) picture.push(picture[i - 1] + (paceAt(((i - 0.5) / M) * size) * size) / M);
            const toPicture = monotone(
                picture.map((_, i) => (i / M) * size),
                picture.map((p) => (p / picture[M]) * total)
            );
            const toStep = monotone(done, steps);
            laid.push({ piece, from: 0, until: 0, starts: whole, size, along: (w) => toStep(toPicture(w)), climbs, up, down, setsOff });
            whole += size;
        });
    };
    // 3. The easing, and from it the duration: long enough that the picture never changes faster than the pace. A
    // camera already moving starts at its own rate where the easing allows. A move round one planet that is to be
    // slower takes that many times longer, though never less than the style's shortest.
    let eased = easingCurve(set.easing);
    let duration = 0;
    const stretch = crossing ? 1 : slower;
    const lasts = () => Math.max(style.shortest, stretch * Math.max(style.shortest, (whole * eased.steepest) / Math.max(1e-6, set.pace)));
    const clock = (t: number) => whole * eased.at(duration > 0 ? t / duration : 1);
    const time = () => {
        const handles = [...set.easing] as [number, number, number, number];
        eased = easingCurve(handles);
        duration = lasts();
        if (moving && whole > 0 && pieces.length > 0) {
            const rate0 = speed0 / scaleAt(p0) / Math.max(1e-3, pictures[0].moving[0] / pieces[0].slow);
            handles[1] = Math.max(0, Math.min((rate0 * duration) / whole, eased.steepest) * Math.max(0.05, handles[0]));
            eased = easingCurve(handles);
            duration = lasts();
        }
        laid.forEach((l, i) => {
            l.from = i === 0 ? 0 : when(l.starts);
            l.until = i === laid.length - 1 ? duration : when(l.starts + l.size);
        });
    };
    const when = (amount: number) => {
        let [lo, hi] = [0, duration];
        for (let i = 0; i < 48; i++) {
            const mid = (lo + hi) / 2;
            if (clock(mid) < amount) lo = mid;
            else hi = mid;
        }
        return (lo + hi) / 2;
    };
    const where = (t: number) => {
        const done = clock(Math.min(duration, Math.max(0, t)));
        let part = laid[laid.length - 1];
        for (const l of laid) {
            if (done <= l.starts + l.size) {
                part = l;
                break;
            }
        }
        return { part, q: t >= duration || part.size <= 0 ? 1 : part.along(Math.min(part.size, Math.max(0, done - part.starts))) };
    };
    // The opening turn of a trip between planets, laid out in time on its own easing, quicker once the camera is
    // well clear of planets, with its last `lockOn` seconds spread out so the view settles onto the line. It must
    // end before the settle starts; `calm` is when it is quiet enough for the crossing to start its climb.
    const turning = easingCurve(set.turn);
    const sweep = [0];
    if (ahead) for (let i = 1; i <= 240; i++) sweep.push(sweep[i - 1] + angleBetween(globeSlerp(v0, ahead, (i - 1) / 240), globeSlerp(v0, ahead, i / 240)));
    const angle = sweep[sweep.length - 1];
    const evenly =
        angle > 1e-9
            ? monotone(
                  sweep,
                  sweep.map((_, i) => i / 240)
              )
            : () => 1;
    const plainly = angle / RAD < 0.5 ? 0 : Math.max(LEAST_TURN, (angle / RAD / Math.max(1e-6, set.turnLimit)) * turning.steepest);
    const TICK = 1 / 240;
    let turnedBy: number[] = [1];
    let calm = 0;
    const schedule = () => {
        turnedBy = [0];
        calm = 0;
        if (!ahead || plainly <= 1e-6) {
            turnedBy = [1];
            return;
        }
        const farFrom = (pos: Vec3) => Math.min(...[body0, body1].map((body) => (body ? dist(pos, body.position) / body.radius : Infinity)));
        const until = across ? across.until : duration;
        const tail = Math.min(0.5, Math.max(0, set.lockOn) / plainly);
        let [hurry, settled] = [1, false];
        for (let attempt = 0; attempt < 6; attempt++) {
            turnedBy = [0];
            let [along, dying] = [0, 0];
            settled = false;
            for (let t = 0; t < duration && !settled; t += TICK) {
                if (along < 1 - tail) {
                    const { part, q } = where(t);
                    const far = smoothstep(Math.log(40), Math.log(400), Math.log(Math.max(1, farFrom(part.piece.pos(q)))));
                    const quicker = 1 + (Math.max(1, set.turnBoost) - 1) * far * (1 - smoothstep(0.35, 1 - tail, along));
                    along = Math.min(1 - tail, along + (TICK * quicker * hurry) / plainly);
                    turnedBy.push(turning.at(along));
                    settled = tail <= 0 && along >= 1;
                } else {
                    dying = Math.min(1, dying + (TICK * hurry) / (2 * tail * plainly));
                    turnedBy.push(turning.at(1 - tail * (1 - dying) * (1 - dying)));
                    settled = dying >= 1;
                }
            }
            if (settled && (turnedBy.length - 1) * TICK <= until + 1e-9) break;
            hurry *= Math.max(1.05, ((turnedBy.length - 1) * TICK) / Math.max(TICK, until));
        }
        turnedBy[turnedBy.length - 1] = 1;
        const rate = (i: number) => ((turnedBy[i] - turnedBy[i - 1]) * angle) / RAD / TICK;
        const rolls = (Math.abs(set.bank) * 1.5) / Math.max(1e-6, set.turnLimit);
        let quiet = turnedBy.length - 1;
        for (let i = turnedBy.length - 1; i > 1; i--) {
            if (rate(i) > 4 || (Math.abs(rate(i) - rate(i - 1)) / TICK) * rolls > 1.5) break;
            quiet = i - 1;
        }
        calm = Math.max(0, quiet * TICK + (set.bank !== 0 ? BANK_OVER / 2 : 0) - 0.2);
    };
    const turnedAt = (t: number) => {
        const at = Math.max(0, t) / TICK;
        const i = Math.floor(at);
        if (i >= turnedBy.length - 1) return 1;
        const [a, b, u] = [turnedBy[i], turnedBy[i + 1], at - i];
        const [before, after] = [turnedBy[Math.max(0, i - 1)], turnedBy[Math.min(turnedBy.length - 1, i + 2)]];
        return a + (b - a) * u + ((b - a - (a - before)) * u * (u - 1)) / 4 + ((after - b - (b - a)) * u * (u - 1)) / 4;
    };
    // Lay out, time and schedule, then move the start of the climb until it meets the moment the view settles; if
    // that is only after the camera is well away, the way out is taken more slowly instead.
    let across: Laid | undefined;
    const index = pieces.findIndex((piece) => piece.crossing);
    const away = index >= 0 ? pictures[index].away : 0;
    const attempt = (easedOff: number, begins: number) => {
        layOut(easedOff, begins);
        time();
        across = laid.find((l) => l.piece.crossing && l.size > 0);
        schedule();
        return across ? calm - when(across.starts + across.climbs) : 0;
    };
    let begins = 0;
    let late = attempt(1, begins);
    for (let round = 0; round < 4 && across && Math.abs(late) > 0.03; round++) {
        const settledBy = Math.max(0, clock(calm) - across.starts) * across.setsOff;
        if (begins >= away && settledBy >= away) break;
        begins = Math.min(away, settledBy);
        late = attempt(1, begins);
    }
    if (across && late > 0.03) {
        let [quick, slow] = [1, 2];
        while (slow < 32 && attempt(slow, away) > 0) [quick, slow] = [slow, slow * 2];
        for (let i = 0; i < 9; i++) {
            const mid = (quick + slow) / 2;
            if (attempt(mid, away) > 0) quick = mid;
            else slow = mid;
        }
        attempt(slow, away);
    }
    // The camera at a time, before effects.
    const plain = (
        t: number
    ): {
        pos: Vec3;
        target: Vec3;
        k: number;
    } => {
        const { part, q } = where(t);
        const { piece } = part;
        const along = piece.pos(q);
        const pos = keepClear(along);
        const turned = piece.look ? smooth(q) : turnedAt(t);
        const view = piece.look ? norm(sub(piece.look(q), along)) : ahead ? globeSlerp(v0, ahead, evenly(turned * angle)) : v0;
        const k = mix(piece.ks[0], piece.ks[1], turned);
        return { pos, target: add(pos, scale(view, Math.exp(mix(Math.log(d0), Math.log(d1), k)))), k };
    };
    // Faster-than-light follows the camera's speed in log terms over the crossing: up as it surges, down as it slows.
    const spool: number[] = [];
    let spoolFrom = 0;
    if (across) {
        spoolFrom = when(across.starts + across.climbs);
        const speeds: number[] = [];
        for (let t = spoolFrom; t <= across.until + 1e-9; t += TICK) speeds.push(dist(plain(t + TICK / 2).pos, plain(t - TICK / 2).pos) / TICK);
        let top = 0;
        speeds.forEach((v, i) => {
            if (v > speeds[top]) top = i;
        });
        const log = (i: number) => Math.log(Math.max(1e-6, speeds[Math.min(speeds.length - 1, Math.max(0, i))]));
        const [first, last, most] = [log(0), log(speeds.length - 1), log(top)];
        speeds.forEach((_, i) => {
            const from = i <= top ? first : last;
            spool.push(smoothstep(0, Math.max(0.7, FULL_BY * (most - from)), log(i) - from));
        });
    }
    const ftlAt = (t: number) => {
        if (!across || spool.length < 2 || t <= spoolFrom || t >= across.until) return 0;
        const at = (t - spoolFrom) / TICK;
        const i = Math.min(spool.length - 2, Math.floor(at));
        return spool[i] + (spool[i + 1] - spool[i]) * (at - i);
    };
    const yaw = (s: { pos: Vec3; target: Vec3 }) => Math.atan2(s.target[0] - s.pos[0], -(s.target[2] - s.pos[2]));
    const blend = (a: number, b: number, k: number) => (k >= 1 ? b : mix(a, b, k));
    const H = 1e-3;
    return {
        duration,
        ftl: (at: number) => ftlAt(Math.min(duration, Math.max(0, at))),
        at(at: number): CameraState {
            const t = Math.min(duration, Math.max(0, at));
            const before = plain(t - H);
            const now = plain(t);
            const after = plain(t + H);
            const span = Math.min(duration, t + H) - Math.max(0, t - H);
            const vel = span > 0 ? scale(sub(after.pos, before.pos), 1 / span) : ([0, 0, 0] as Vec3);
            const speed = len(vel);
            const fast = smoothstep(style.lensKick.from, style.lensKick.full, speed);
            const ftl = ftlAt(t);
            const jolt = Math.min(1, (Math.abs(ftlAt(t + H) - ftlAt(t - H)) / (2 * H)) * 0.25);
            const surge = speed > 1e-6 ? Math.abs(dist(after.pos, now.pos) - dist(now.pos, before.pos)) / (H * H) / speed : 0;
            const shakeLevel = Math.max(fast * smoothstep(style.shake.from, style.shake.full, surge), jolt) ** 2;
            const amount = style.shake.degrees * shakeLevel;
            const x = t * style.shake.frequency;
            const turn = yaw(after) - yaw(before);
            const yawRate = span > 0 ? (turn - 2 * Math.PI * Math.round(turn / (2 * Math.PI))) / span / RAD : 0;
            const over = Math.min(BANK_OVER, t, duration - t);
            const [earlier, later] = [t - over, t + over];
            const swung = yaw(plain(later)) - yaw(plain(earlier));
            const swinging = later > earlier ? (swung - 2 * Math.PI * Math.round(swung / (2 * Math.PI))) / (later - earlier) / RAD / Math.max(1e-6, set.turnLimit) : 0;
            return {
                pos: now.pos,
                vel,
                target: t >= duration ? to.target : now.target,
                targetVel: span > 0 ? scale(sub(after.target, before.target), 1 / span) : [0, 0, 0],
                fov: blend(from.fov, to.fov, now.k),
                roll: blend(from.roll, to.roll, now.k),
                hero: [blend(from.hero[0], to.hero[0], now.k), blend(from.hero[1], to.hero[1], now.k)] as Vec2,
                kick: style.lensKick.degrees * fast,
                lean: 0 - style.lean * yawRate - (crossing ? set.bank : set.bankNear) * ((1.5 * swinging) / (1 + Math.abs(swinging) / 2)),
                shake: [amount * noise(x, 1), amount * noise(x, 8), amount * 0.5 * noise(x, 14)],
                shakeLevel,
                ftl,
                heading: speed > 1e-9 ? scale(vel, 1 / speed) : [0, 0, 1],
                speed,
                u: duration > 0 ? t / duration : 1,
                t,
            };
        },
    };
}
