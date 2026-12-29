// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// Small vector helpers on plain number arrays, so the rig needs nothing else.

import type { Vec3 } from "./types";
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const dist = (a: Vec3, b: Vec3): number => len(sub(a, b));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
export function norm(a: Vec3): Vec3 {
    const l = len(a);
    return l > 0 ? scale(a, 1 / l) : [0, 0, 1];
}
/** Some unit vector at right angles to a. */
export function perpendicular(a: Vec3): Vec3 {
    const other: Vec3 = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    return norm(cross(a, other));
}
/** v rotated about a unit axis by an angle in radians. */
export function rotate(v: Vec3, axis: Vec3, angle: number): Vec3 {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return add(add(scale(v, c), scale(cross(axis, v), s)), scale(axis, dot(axis, v) * (1 - c)));
}
/** The angle between two unit vectors, in radians. */
export const angleBetween = (a: Vec3, b: Vec3): number => Math.acos(Math.min(1, Math.max(-1, dot(a, b))));
/** Unit vector a turned towards b by an angle in radians. */
export function turnToward(a: Vec3, b: Vec3, angle: number): Vec3 {
    const axis = cross(a, b);
    return norm(rotate(a, len(axis) > 1e-6 ? norm(axis) : perpendicular(a), angle));
}
/** Spherical interpolation of unit vectors; t may overshoot. Opposite vectors pick one fixed way round. */
export function slerp(a: Vec3, b: Vec3, t: number): Vec3 {
    const d = Math.min(1, Math.max(-1, dot(a, b)));
    const angle = Math.acos(d);
    if (angle < 1e-5) return norm([mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]);
    if (angle > Math.PI - 1e-4) return norm(rotate(a, perpendicular(a), t * Math.PI));
    const s = Math.sin(angle);
    const wa = Math.sin((1 - t) * angle) / s;
    const wb = Math.sin(t * angle) / s;
    return [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb];
}
/** The change of longitude (about world y) from a to b, in radians, choosing the way round nearest `like`. */
export function globeTurn(a: Vec3, b: Vec3, like = 0): number {
    const turn = Math.atan2(b[0], b[2]) - Math.atan2(a[0], a[2]);
    return turn - 2 * Math.PI * Math.round((turn - like) / (2 * Math.PI));
}
/** From a to b with latitude and longitude each changing evenly, so the path avoids the poles; t may overshoot. */
export function globeSlerp(a: Vec3, b: Vec3, t: number, like = 0): Vec3 {
    const latA = Math.asin(Math.min(1, Math.max(-1, a[1])));
    const latB = Math.asin(Math.min(1, Math.max(-1, b[1])));
    const lonA = Math.atan2(a[0], a[2]);
    const turn = globeTurn(a, b, like);
    const lat = mix(latA, latB, t);
    const lon = lonA + turn * t;
    return [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
}
export function smoothstep(lo: number, hi: number, x: number): number {
    if (hi <= lo) return x >= hi ? 1 : 0;
    const t = clamp01((x - lo) / (hi - lo));
    return t * t * (3 - 2 * t);
}
