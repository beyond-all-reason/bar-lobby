// SPDX-FileCopyrightText: 2026 The BAR Lobby Authors
//
// SPDX-License-Identifier: MIT

// How high a planet's ground stands round a place: what anything laid over the ground there (a site's mark: see
// ../siteMark.ts) has to clear. A planet's ground is drawn two ways. Its ball is raised by its height map, a vertex
// at a time, so between two vertices the ground stands no higher than they do. A region's mesh (see region.ts) is
// raised by a height of its own at every vertex, and can be made taller still. Both are looked through here over a
// round patch of the planet, and the highest ground found is given on the scale of the height map: 0 is its lowest
// ground and 1 the top of the ball's range, which a region's mesh can go past.

import * as THREE from "three";

const RAD = Math.PI / 180;

/** A small copy of a planet's height map, four numbers a point: row 0 is the north pole, column 0 longitude -180. */
export interface HeightCopy {
    data: Uint8ClampedArray;
    width: number;
    height: number;
}

/**
 * The highest ground on a height map within `reach` radians of a place, from 0 to 1. Every point of the map that
 * the patch touches counts, and the place's own point always does.
 */
export function highestOnMap(map: HeightCopy, latDeg: number, lonDeg: number, reach: number): number {
    const { data, width, height } = map;
    if (width < 1 || height < 1) return 0;
    const lat = latDeg * RAD;
    const span = Math.min(Math.PI, Math.max(0, reach));
    const rowOf = (at: number) => ((Math.PI / 2 - at) / Math.PI) * height;
    const first = Math.max(0, Math.floor(rowOf(lat + span)) - 1);
    const last = Math.min(height - 1, Math.ceil(rowOf(lat - span)) + 1);
    const middle = (((lonDeg + 180) / 360) % 1) * width;
    let most = 0;
    for (let y = first; y <= last; y++) {
        // How far round this row the patch reaches: all of it at a pole, less the further the row is from the place.
        const rowLat = Math.PI / 2 - ((y + 0.5) / height) * Math.PI;
        const across = Math.cos(lat) * Math.cos(rowLat);
        const cosine = across > 1e-9 ? (Math.cos(span) - Math.sin(lat) * Math.sin(rowLat)) / across : -1;
        const half = cosine <= -1 ? width / 2 : (Math.acos(Math.min(1, cosine)) / (2 * Math.PI)) * width;
        // A point to either side as well, and never more than once round.
        const from = Math.floor(middle - half) - 1;
        const columns = Math.min(width, Math.ceil(middle + half) + 2 - from);
        for (let i = 0; i < columns; i++) {
            const value = data[(y * width + ((((from + i) % width) + width) % width)) * 4];
            if (value > most) most = value;
        }
    }
    return most / 255;
}

/**
 * The highest ground of a region's mesh within `reach` radians of a direction, with the mesh drawn `scale` times as
 * tall, on the scale of the planet's height map. `direction` is a unit vector in the mesh's own axes (see
 * meshDirection in region.ts). Null where the mesh has no ground that near.
 *
 * Every vertex is looked at, a few million numbers: for one place, once, not for every frame.
 */
export function highestOnMesh(mesh: THREE.BufferGeometry, direction: THREE.Vector3, reach: number, scale: number): number | null {
    const position = mesh.getAttribute("position");
    const heights = mesh.getAttribute("regionHeight");
    const rise = mesh.getAttribute("regionRise");
    if (!position || !heights) return null;
    const [p, h, r] = [position.array, heights.array, rise?.array];
    const { x, y, z } = direction;
    const least = Math.cos(Math.min(Math.PI, Math.max(0, reach)));
    let most: number | null = null;
    for (let v = 0, count = Math.min(position.count, heights.count); v < count; v++) {
        if (p[v * 3] * x + p[v * 3 + 1] * y + p[v * 3 + 2] * z < least) continue;
        // As the surface's shader raises it: its own height, and what it gains for each extra "times as tall".
        const stands = h[v] + (scale - 1) * (r ? r[v * 2] : 0);
        if (most === null || stands > most) most = stands;
    }
    return most;
}
