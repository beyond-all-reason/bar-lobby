// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Where the sun stands for a place, and which bodies should be drawn as full planets: kept free of three.js so
// they can be tested.

import type { Vec3 } from "../../rig";

const RAD = Math.PI / 180;
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Vec3, fallback: Vec3): Vec3 => {
    const l = length(a);
    return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : fallback;
};

/** Degrees the sun stands above the horizon at the place being looked at. Low, so it rakes across the ground. */
export const SUN_HEIGHT = 30;
/** Where the sun stands on that place's compass: degrees round from north towards west. */
export const SUN_BEARING = 65;

/**
 * The direction towards the sun for a place, as a unit vector, from the place's own axes (z out of the planet, y
 * north, x east). The sun belongs to the place and not to the camera: it stays put while the view moves over the
 * place, the ground there is lit from one side, and the far side of the planet is in night.
 */
export function placeSun(frame: { x: Vec3; y: Vec3; z: Vec3 }, height = SUN_HEIGHT, bearing = SUN_BEARING): Vec3 {
    const [up, flat] = [Math.sin(height * RAD), Math.cos(height * RAD)];
    const [north, west] = [flat * Math.cos(bearing * RAD), flat * Math.sin(bearing * RAD)];
    return unit([0, 1, 2].map((i) => frame.z[i] * up + frame.y[i] * north - frame.x[i] * west) as Vec3, frame.z);
}

/** The sun part of the way from one place's to another's, swung round the shorter way: `t` is 0 to 1. */
export function swingSun(from: Vec3, to: Vec3, t: number): Vec3 {
    const angle = Math.acos(Math.min(1, Math.max(-1, dot(from, to))));
    if (angle < 1e-4) return to;
    const [a, b] = [Math.sin((1 - t) * angle) / Math.sin(angle), Math.sin(t * angle) / Math.sin(angle)];
    return unit([from[0] * a + to[0] * b, from[1] * a + to[1] * b, from[2] * a + to[2] * b], to);
}

/** Within this many world units of a body, the camera is at it. */
export const AT_RANGE = 400;
/** A body within this many degrees of the direction of travel is the one being flown to. */
export const AHEAD_DEGREES = 6;
/** Below this speed (world units a second) the camera is not going anywhere. */
export const MOVING_SPEED = 5;

/**
 * The bodies that should be full planets now: the nearest one the camera is at, and the one straight ahead while it
 * is moving. The destination is picked up while it is still a few pixels wide, so it can load before it is seen.
 */
export function wantedPlanets(camera: { pos: Vec3; heading: Vec3; speed: number }, bodies: { id: string; at: Vec3 }[]): string[] {
    const wanted: string[] = [];
    let nearest: { id: string; distance: number } | null = null;
    for (const body of bodies) {
        const distance = length(sub(body.at, camera.pos));
        if (distance <= AT_RANGE && (!nearest || distance < nearest.distance)) nearest = { id: body.id, distance };
    }
    if (nearest) wanted.push(nearest.id);
    if (camera.speed >= MOVING_SPEED) {
        const heading = unit(camera.heading, [0, 0, 1]);
        let ahead: { id: string; along: number } | null = null;
        for (const body of bodies) {
            if (body.id === nearest?.id) continue;
            const along = dot(heading, unit(sub(body.at, camera.pos), [0, 0, 0]));
            if (along >= Math.cos(AHEAD_DEGREES * RAD) && (!ahead || along > ahead.along)) ahead = { id: body.id, along };
        }
        if (ahead) wanted.push(ahead.id);
    }
    return wanted;
}
