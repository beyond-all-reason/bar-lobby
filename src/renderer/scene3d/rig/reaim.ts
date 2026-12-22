// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// A move re-aimed in flight: the player asked for another place while the camera was still on its way to the last
// one, perhaps at the height of a trip. The camera does not stop dead and set off again, nor carry its old speed
// into the new move. It sheds its speed the way it was going, as something heavy would, while the new move takes
// over; the faster-than-light it was in winds down as it would at the end of a trip; and whatever the new move does
// (turning round, a short hop, or a trip of its own that winds the effect back up) starts from there. The effect
// winding down still counts as faster-than-light on screen (see ftlGone), so the interface of a mission waits for it
// as it waits for any.
//
// Near a planet the new move is planned from rest where the camera will have stopped. Out in open space that would be
// a slow start from nowhere, turning round on the spot in an empty sky; there it joins the second half of a trip
// instead (see joinTrip), turning to face the new place while it gathers speed.
//
// The new move starts from where the camera comes to rest. Until then the camera is that move plus
// what is left of its run on: at the moment of the re-aim the two add up to exactly the camera on screen, its place,
// its speed and where it looks, and by the time it has stopped what is left is nothing.

import type { CameraMotion, CameraPath, CameraRest, CameraState, Solid, Style, Vec2, Vec3 } from "./types";
import { add, dot, len, mix, norm, scale, smoothstep, sub } from "./vec";

/** The camera at the moment of a re-aim: its motion, and its effects where it was drawn with them. */
export type InFlight = CameraMotion & Partial<Pick<CameraState, "ftl" | "kick" | "lean" | "shake" | "shakeLevel">>;

/** A level of faster-than-light below which nothing of it can be seen. */
const FAINT = 0.01;

/** The share of the style's `momentum` a re-aimed camera runs on for: it is wanted elsewhere, so it does not dawdle. */
const RUN_ON = 0.5;

/** Seconds over which the lens kick of the speed a camera was re-aimed at is let go of, at the least. */
const LENS_SETTLES = 1.2;

/** How much faster than the style's swing the view may turn out in open space, where there are only stars to see turn. */
const OPEN_TURN = 1.4;

/** How far along a run on of one second the camera has come at share s of it, starting at speed 1 and ending still. */
const coasted = (s: number) => (s >= 1 ? 0.5 : s - s * s * s + (s * s * s * s) / 2);

/**
 * How far the camera may run on along `heading` before it comes too near a planet: never closer than the style's
 * clearance, nor more than half its height above the surface it is coming down towards.
 */
function roomAhead(pos: Vec3, heading: Vec3, solids: Solid[], clearance: number): number {
    let room = Infinity;
    for (const solid of solids) {
        const off = sub(pos, solid.position);
        const centre = len(off);
        const keep = Math.min((1 + clearance) * solid.radius, solid.radius + 0.5 * Math.max(0, centre - solid.radius));
        const along = dot(off, heading);
        const gap = centre * centre - keep * keep;
        if (along >= 0 || gap <= 0) continue;
        const reach = along * along - gap;
        if (reach > 0) room = Math.min(room, -along - Math.sqrt(reach));
    }
    return room;
}

/**
 * Where a camera in flight comes to rest, and the path that brings it there into the move planned from that rest.
 * The run on lasts half the style's `momentum` seconds, less where that would carry the camera too near a planet.
 */
export function shedSpeed(
    flying: InFlight,
    solids: Solid[],
    style: Style
): {
    rest: CameraMotion;
    into(planned: CameraPath): CameraPath;
} {
    const speed = len(flying.vel);
    const lasts = Math.max(1e-3, style.momentum * RUN_ON);
    const room = speed > 1e-9 ? roomAhead(flying.pos, scale(flying.vel, 1 / speed), solids, style.clearance) : Infinity;
    const runs = speed > 1e-9 ? Math.max(1e-3, Math.min(lasts, (2 * room) / speed)) : lasts;
    // The point looked at. On a planet (within three radii, as the planners count it) it goes on as it was going, so
    // it stays on that planet. Out in space it runs on with the camera and goes on turning the view as it was
    // turning; how it was moving along the line of sight is let go of at once. That changes nothing on screen, but
    // carried on it would start the new move looking at a point nearer or further off, which the planners take for
    // a different kind of shot.
    const onPlanet = solids.some((solid) => len(sub(flying.target, solid.position)) < 3 * solid.radius);
    const look = sub(flying.target, flying.pos);
    const sight = len(look) > 1e-9 ? scale(look, 1 / len(look)) : ([0, 0, 0] as Vec3);
    const slip = sub(flying.targetVel, flying.vel);
    const targetVel = onPlanet ? flying.targetVel : add(flying.vel, sub(slip, scale(sight, dot(slip, sight))));
    const rest: CameraMotion = {
        pos: add(flying.pos, scale(flying.vel, 0.5 * runs)),
        vel: [0, 0, 0],
        target: add(flying.target, scale(targetVel, 0.5 * runs)),
        targetVel: [0, 0, 0],
        fov: flying.fov,
        roll: flying.roll,
        hero: flying.hero,
    };
    const ftl = flying.ftl ?? 0;
    // The effect goes off at the pace it goes off at the end of a trip, from wherever it stood, though never in less
    // than a quarter of that time: a faint one is not snapped off either. A trace too faint to be seen (the last of
    // a trip's own fade) is let go of at once.
    const fades = ftl > FAINT ? Math.max(1e-3, style.ftl.fadeOut * Math.max(0.25, Math.min(1, ftl))) : 0;
    return {
        rest,
        into(planned: CameraPath): CameraPath {
            const duration = Math.max(planned.duration, runs, fades);
            const first = planned.at(0);
            // What the new move does not give at its start that the camera had: let go of over the run on.
            const lean = (flying.lean ?? first.lean) - first.lean;
            const shake = flying.shake ? sub(flying.shake, first.shake) : ([0, 0, 0] as Vec3);
            const shakeLevel = (flying.shakeLevel ?? first.shakeLevel) - first.shakeLevel;
            const left = (t: number) => 1 - smoothstep(0, runs, t);
            // The lens goes over to the kick of the new move's speed no faster than this, though the speed itself may
            // pass through nothing on the way: a camera turned back would otherwise have its lens snap in and out.
            const kickOf = (speed: number) => style.lensKick.degrees * smoothstep(style.lensKick.from, style.lensKick.full, speed);
            const kick = flying.kick ?? kickOf(speed);
            const lens = Math.min(duration, Math.max(runs, LENS_SETTLES));
            const fading = (t: number) => (fades > 0 ? ftl * (1 - smoothstep(0, fades, t)) : 0);
            const plannedFtl = planned.ftl ? planned.ftl.bind(planned) : (t: number) => planned.at(t).ftl;
            return {
                duration,
                ftl: (t: number) => Math.max(plannedFtl(t), fading(Math.min(duration, Math.max(0, t)))),
                at(at: number): CameraState {
                    const t = Math.min(duration, Math.max(0, at));
                    const s = planned.at(t);
                    const k = t / runs;
                    const off = coasted(k) * runs - 0.5 * runs;
                    const still = left(t);
                    const pos = add(s.pos, scale(flying.vel, off));
                    const vel = add(s.vel, scale(flying.vel, still));
                    const moving = len(vel);
                    return {
                        ...s,
                        pos,
                        vel,
                        target: add(s.target, scale(targetVel, off)),
                        targetVel: add(s.targetVel, scale(targetVel, still)),
                        speed: moving,
                        heading: moving > 1e-9 ? scale(vel, 1 / moving) : s.heading,
                        kick: mix(kick, kickOf(moving), smoothstep(0, lens, t)),
                        lean: s.lean + lean * still,
                        shake: add(s.shake, scale(shake, still)),
                        shakeLevel: s.shakeLevel + shakeLevel * still,
                        ftl: Math.max(s.ftl, fading(t)),
                        u: t / duration,
                        t,
                    };
                },
            };
        },
    };
}

const RAD = Math.PI / 180;
/** An angle brought within half a turn of nothing. */
const wrap = (angle: number) => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));
const yawOf = (view: Vec3) => Math.atan2(view[0], -view[2]);
const pitchOf = (view: Vec3) => Math.asin(Math.min(1, Math.max(-1, view[1])));

/**
 * The way from `rest` to a shot for a camera out in open space, or null where it is too near a planet, or the shot too near it, for this. It is
 * the second half of a trip that would have passed through that rest: `plan` is given where such a trip would have
 * set off, as far behind the camera as the shot is ahead. The camera turns to face the way the trip goes as the trip
 * comes up to pace, so there is no standing still, and the trip's faster-than-light comes on as the view lines up.
 */
export function joinTrip(rest: CameraMotion, to: CameraRest, solids: Solid[], style: Style, plan: (from: CameraMotion) => CameraPath): CameraPath | null {
    const open = 3 * style.swingWithin;
    if (solids.some((solid) => len(sub(rest.pos, solid.position)) < open)) return null;
    const ahead = sub(to.target, rest.pos);
    if (len(ahead) < 8 * open) return null;
    const course = norm(ahead);
    const setsOff = sub(rest.pos, ahead);
    const still: Vec3 = [0, 0, 0];
    const trip = plan({ ...to, pos: sub(setsOff, scale(course, len(sub(to.pos, to.target)))), vel: still, target: setsOff, targetVel: still });

    // When the trip passes nearest the rest.
    let joined = 0.5 * trip.duration;
    for (let reach = 0.5 * trip.duration; reach > 1e-3; reach /= 8) {
        let nearest = Infinity;
        const about = joined;
        for (let i = -12; i <= 12; i++) {
            const t = Math.min(trip.duration, Math.max(0, about + (i / 12) * reach));
            const off = len(sub(trip.at(t).pos, rest.pos));
            if (off < nearest) [nearest, joined] = [off, t];
        }
    }

    const first = trip.at(joined);
    const aside = sub(rest.pos, first.pos);
    const sight = sub(rest.target, rest.pos);
    const [view0, view1] = [norm(sight), norm(sub(first.target, first.pos))];
    const [yaw0, yaw1, pitch0] = [yawOf(view0), yawOf(view1), pitchOf(view0)];
    // Which way round it turns is settled once: turning right about, either way is as short.
    const about = wrap(yaw1 - yaw0);
    const degrees = Math.max(Math.abs(about), Math.abs(pitchOf(view1) - pitch0)) / RAD;
    // The turn's speed rises and falls smoothly, at its height half as fast again as on average.
    const turns = Math.max(style.swingEase + 0.5, (1.5 * degrees) / (style.swing * OPEN_TURN));
    const duration = trip.duration - joined + 0.5 * turns;

    const at = (time: number): CameraState => {
        const t = Math.min(duration, Math.max(0, time));
        const x = Math.min(1, t / turns);
        const done = x * x * (3 - 2 * x);
        const rate = (6 * x * (1 - x)) / turns;
        // The trip's own clock comes up to pace over the turn.
        const clock = t >= turns ? t - 0.5 * turns : turns * (x * x * x - (x * x * x * x) / 2);
        const s = trip.at(joined + clock);
        const pos = add(s.pos, scale(aside, 1 - done));
        const vel = sub(scale(s.vel, done), scale(aside, rate));
        if (x >= 1) return { ...s, u: t / duration, t };
        const wanted = sub(s.target, s.pos);
        const view = norm(wanted);
        const yaw = yaw0 + done * (about + wrap(yawOf(view) - yaw1));
        const pitch = mix(pitch0, pitchOf(view), done);
        const facing: Vec3 = [Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), -Math.cos(pitch) * Math.cos(yaw)];
        const reach = Math.exp(mix(Math.log(Math.max(1e-6, len(sight))), Math.log(Math.max(1e-6, len(wanted))), done));
        const offLine = Math.acos(Math.min(1, Math.max(-1, dot(facing, view)))) / RAD;
        const speed = len(vel);
        return {
            ...s,
            pos,
            vel,
            target: add(pos, scale(facing, reach)),
            targetVel: vel,
            speed,
            heading: speed > 1e-9 ? scale(vel, 1 / speed) : s.heading,
            fov: mix(rest.fov, s.fov, done),
            roll: mix(rest.roll, s.roll, done),
            hero: [mix(rest.hero[0], s.hero[0], done), mix(rest.hero[1], s.hero[1], done)] as Vec2,
            lean: s.lean * done - style.lean * (about / RAD) * rate,
            shake: scale(s.shake, done),
            shakeLevel: s.shakeLevel * done,
            ftl: s.ftl * done * (1 - smoothstep(10, 40, offLine)),
            u: t / duration,
            t,
        };
    };
    return { duration, at };
}
